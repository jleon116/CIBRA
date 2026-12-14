//! Motor de análisis local. Nada de lo que lee sale del equipo y nunca borra ni modifica archivos.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File, Metadata};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use walkdir::WalkDir;

const CHUNK: usize = 64 * 1024;
const MAX_FILE: u64 = 500 * 1024 * 1024;
const MAX_FINDINGS: usize = 500;
const MAX_CANDIDATES: usize = 200;

/// Cadena EICAR partida en dos para que este código fuente no parezca el archivo de prueba.
const EICAR_A: &str = r"X5O!P%@AP[4\PZX54(P^)7CC)7}$";
const EICAR_B: &str = "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
/// Marcador propio: otros antivirus lo ignoran, así se puede probar con un archivo real en disco.
pub const CIBRA_TEST: &str = "CIBRA-ARCHIVO-DE-PRUEBA-INOFENSIVO";

const DOCUMENT_EXT: &[&str] = &["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "jpg", "jpeg", "png", "gif", "mp3", "mp4"];
const PROGRAM_EXT: &[&str] = &["exe", "scr", "com", "pif", "bat", "cmd", "vbs", "js", "jse", "wsf", "ps1", "hta", "msi", "jar"];
const SCRIPT_EXT: &[&str] = &["ps1", "bat", "cmd", "vbs", "js", "jse", "wsf", "hta"];

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Finding {
    pub path: String,
    pub sha256: String,
    /// "malicious" (firma conocida) o "suspicious" (heurística).
    pub severity: &'static str,
    pub rule: &'static str,
    pub message: &'static str,
}

/// Archivo ejecutable o script cuyo hash vale la pena consultar en la nube.
#[derive(Serialize, Clone, Debug)]
pub struct Candidate {
    pub path: String,
    pub sha256: String,
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Summary {
    pub files_scanned: u64,
    pub files_skipped: u64,
    pub findings: Vec<Finding>,
    pub candidates: Vec<Candidate>,
    pub duration_ms: u64,
    pub cancelled: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Progress {
    pub files_scanned: u64,
    pub findings: usize,
    pub current: String,
}

type Rule = (&'static str, &'static str, &'static str);

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn extension(name: &str) -> &str {
    name.rsplit_once('.').map_or("", |(_, e)| e)
}

fn inspect(file_name: &str, size: u64, head: &[u8]) -> Option<Rule> {
    if size <= 128 {
        let text = String::from_utf8_lossy(head);
        let text = text.trim_end_matches([' ', '\t', '\r', '\n', '\u{1a}']);
        if text == [EICAR_A, EICAR_B].concat() {
            return Some(("malicious", "EICAR", "Archivo de prueba estándar EICAR. Es inofensivo y sirve para comprobar el antivirus."));
        }
        if text == CIBRA_TEST {
            return Some(("malicious", "CIBRA_TEST", "Archivo de prueba de Cibra. Es inofensivo."));
        }
    }

    let name = file_name.to_lowercase();
    if name.contains('\u{202e}') {
        return Some(("suspicious", "RTLO_NAME", "El nombre usa un carácter invisible para ocultar la extensión real."));
    }
    let ext = extension(&name);
    let inner = name.strip_suffix(ext).and_then(|s| s.strip_suffix('.')).map_or("", extension);
    if PROGRAM_EXT.contains(&ext) && DOCUMENT_EXT.contains(&inner.trim()) {
        return Some(("suspicious", "DOUBLE_EXTENSION", "Parece un documento o imagen, pero es un programa (doble extensión)."));
    }
    if DOCUMENT_EXT.contains(&ext) && head.len() > 64 && head.starts_with(b"MZ") {
        return Some(("suspicious", "HIDDEN_PROGRAM", "Tiene extensión de documento, pero por dentro es un programa de Windows."));
    }
    if SCRIPT_EXT.contains(&ext) {
        let code = String::from_utf8_lossy(head).to_lowercase();
        let has = |needles: &[&str]| needles.iter().any(|n| code.contains(n));
        let hidden_command = code.contains("powershell") && has(&[" -enc ", "-encodedcommand", "frombase64string"]);
        let download_and_run = has(&["downloadstring", "downloadfile"]) && has(&["invoke-expression", "iex ", "iex(", "start-process"]);
        if hidden_command || download_and_run {
            return Some(("suspicious", "RISKY_SCRIPT", "Script que descarga u oculta comandos. Ábrelo solo si sabes de dónde viene."));
        }
    }
    None
}

/// Archivos de OneDrive que solo están en la nube: leerlos obligaría a descargarlos.
#[cfg(windows)]
fn cloud_only(meta: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    meta.file_attributes() & (0x0040_0000 | 0x0004_0000 | 0x0000_1000) != 0
}
#[cfg(not(windows))]
fn cloud_only(_: &Metadata) -> bool {
    false
}

/// Calcula el SHA-256 por bloques (memoria constante) y conserva el primero para las reglas.
fn read_file(path: &Path, cancel: &AtomicBool) -> io::Result<(String, Vec<u8>, u64)> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; CHUNK];
    let mut head = Vec::new();
    let mut size = 0u64;
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(io::Error::from(io::ErrorKind::Interrupted));
        }
        let read = match file.read(&mut buffer) {
            Ok(n) => n,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        if head.len() < CHUNK {
            let take = read.min(CHUNK - head.len());
            head.extend_from_slice(&buffer[..take]);
        }
        size += read as u64;
    }
    Ok((hex(&hasher.finalize()), head, size))
}

/// Analiza un archivo o una carpeta completa. No sigue enlaces simbólicos.
pub fn scan(root: &Path, cancel: &AtomicBool, mut on_progress: impl FnMut(Progress)) -> Summary {
    let started = Instant::now();
    let mut last_report = started;
    let mut out = Summary::default();

    for entry in WalkDir::new(root).follow_links(false) {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        let Ok(entry) = entry else {
            out.files_skipped += 1;
            continue;
        };
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        match entry.metadata() {
            Ok(m) if m.len() <= MAX_FILE && !cloud_only(&m) => {}
            _ => {
                out.files_skipped += 1;
                continue;
            }
        }
        let (sha256, head, size) = match read_file(path, cancel) {
            Ok(result) => result,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => break,
            Err(_) => {
                out.files_skipped += 1;
                continue;
            }
        };
        out.files_scanned += 1;

        let name = entry.file_name().to_string_lossy();
        let shown = path.to_string_lossy().into_owned();
        if let Some((severity, rule, message)) = inspect(&name, size, &head) {
            if out.findings.len() < MAX_FINDINGS {
                out.findings.push(Finding { path: shown.clone(), sha256, severity, rule, message });
            }
        } else if out.candidates.len() < MAX_CANDIDATES
            && (head.starts_with(b"MZ") || SCRIPT_EXT.contains(&extension(&name.to_lowercase())))
        {
            out.candidates.push(Candidate { path: shown.clone(), sha256 });
        }

        if last_report.elapsed() >= Duration::from_millis(150) {
            last_report = Instant::now();
            on_progress(Progress { files_scanned: out.files_scanned, findings: out.findings.len(), current: shown });
        }
    }

    out.cancelled = cancel.load(Ordering::Relaxed);
    out.duration_ms = started.elapsed().as_millis() as u64;
    out
}

/// Pasa EICAR por el motor sin escribirlo en disco (Windows Defender lo borraría antes).
pub fn eicar_self_test() -> Option<Finding> {
    let sample = [EICAR_A, EICAR_B].concat();
    let (severity, rule, message) = inspect("eicar.com", sample.len() as u64, sample.as_bytes())?;
    Some(Finding {
        path: "Muestra EICAR en memoria".into(),
        sha256: hex(&Sha256::digest(sample.as_bytes())),
        severity,
        rule,
        message,
    })
}

/// Crea archivos inofensivos que Cibra debe detectar, en `base/Cibra-Prueba`.
pub fn create_samples(base: &Path) -> io::Result<PathBuf> {
    let dir = base.join("Cibra-Prueba");
    fs::create_dir_all(&dir)?;
    fs::write(dir.join("prueba-cibra.txt"), CIBRA_TEST)?;
    fs::write(dir.join("factura.pdf.bat"), "@echo Archivo de prueba de Cibra. No hace nada.\r\n")?;
    fs::write(dir.join("nota-normal.txt"), "Este archivo es normal.\r\n")?;
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("cibra-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn eicar_tiene_el_hash_oficial() {
        let finding = eicar_self_test().unwrap();
        assert_eq!(finding.sha256, "275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f");
        assert_eq!(finding.rule, "EICAR");
    }

    #[test]
    fn detecta_las_muestras_y_respeta_los_archivos_normales() {
        let base = temp("muestras");
        let dir = create_samples(&base).unwrap();
        let summary = scan(&dir, &AtomicBool::new(false), |_| {});
        let mut rules: Vec<_> = summary.findings.iter().map(|f| f.rule).collect();
        rules.sort();
        assert_eq!(rules, ["CIBRA_TEST", "DOUBLE_EXTENSION"]);
        assert_eq!(summary.files_scanned, 3);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn reglas_heuristicas() {
        let rule = |name: &str, body: &[u8]| inspect(name, body.len() as u64, body).map(|r| r.1);
        let program = [b"MZ".as_slice(), &[0u8; 100]].concat();
        assert_eq!(rule("foto.jpg", &program), Some("HIDDEN_PROGRAM"));
        assert_eq!(rule("setup.exe", &program), None);
        assert_eq!(rule("a\u{202e}fdp.exe", b"x"), Some("RTLO_NAME"));
        assert_eq!(rule("x.ps1", b"powershell -enc SQBFAFgA"), Some("RISKY_SCRIPT"));
        assert_eq!(rule("app.min.js", b"console.log(1)"), None);
        assert_eq!(rule("mi.informe.v2.pdf", b"%PDF-1.7"), None);
    }

    #[test]
    fn calcula_el_hash_de_archivos_grandes_y_permite_cancelar() {
        let dir = temp("grande");
        let body = vec![7u8; CHUNK * 3 + 5];
        fs::write(dir.join("big.bin"), &body).unwrap();
        let (hash, head, size) = read_file(&dir.join("big.bin"), &AtomicBool::new(false)).unwrap();
        assert_eq!(hash, hex(&Sha256::digest(&body)));
        assert_eq!((head.len(), size), (CHUNK, body.len() as u64));
        let summary = scan(&dir, &AtomicBool::new(true), |_| {});
        assert!(summary.cancelled && summary.files_scanned == 0);
        fs::remove_dir_all(dir).unwrap();
    }
}
