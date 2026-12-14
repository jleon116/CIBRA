//! Señales de ransomware: archivos que pasan a parecer cifrados en ráfaga, y borrados masivos.

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};

const WINDOW_MS: u64 = 10_000;
const COOLDOWN_MS: u64 = 60_000;
/// Archivos distintos que parecen cifrados dentro de la ventana.
const ENCRYPTED_LIMIT: usize = 10;
/// Borrados o renombrados dentro de la ventana (solo advierte).
const REMOVED_LIMIT: usize = 200;
pub const HEAD: usize = 4096;
const MIN_SAMPLE: usize = 512;
/// Comprimidos y descargas a medias: añaden extensión y parecen aleatorios sin ser un ataque.
const PACKED: &[&str] = &["gz", "br", "zst", "xz", "bz2", "7z", "rar", "crdownload", "part", "download", "partial"];

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Change {
    Written,
    Removed,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Signal {
    Encryption,
    MassRemoval,
}

/// Entropía en bits por byte: el texto ronda 4-5; los datos cifrados, casi 8.
pub fn entropy(data: &[u8]) -> f64 {
    if data.is_empty() {
        return 0.0;
    }
    let mut count = [0usize; 256];
    for &b in data {
        count[b as usize] += 1;
    }
    let total = data.len() as f64;
    count.iter().filter(|&&c| c > 0).map(|&c| {
        let p = c as f64 / total;
        -p * p.log2()
    }).sum()
}

/// ¿Coincide la firma con la extensión? `None`: extensión que no conocemos.
fn magic_ok(ext: &str, head: &[u8]) -> Option<bool> {
    let starts = |m: &[u8]| head.starts_with(m);
    Some(match ext {
        "pdf" => starts(b"%PDF"),
        "png" => starts(b"\x89PNG"),
        "jpg" | "jpeg" => starts(b"\xff\xd8\xff"),
        "gif" => starts(b"GIF8"),
        "zip" | "docx" | "xlsx" | "pptx" | "odt" | "ods" => starts(b"PK"),
        "doc" | "xls" | "ppt" => starts(b"\xd0\xcf\x11\xe0"),
        "mp4" | "mov" => head.len() > 8 && &head[4..8] == b"ftyp",
        "mp3" => starts(b"ID3") || (head.len() > 1 && head[0] == 0xff && head[1] & 0xe0 == 0xe0),
        // Formatos de texto: no tienen firma, se juzgan solo por la entropía.
        "txt" | "csv" | "md" | "json" | "xml" | "html" => false,
        _ => return None,
    })
}

/// ¿El contenido ya no corresponde al tipo de archivo y parece aleatorio?
pub fn looks_encrypted(path: &Path, head: &[u8]) -> bool {
    if head.len() < MIN_SAMPLE {
        return false;
    }
    let name = path.file_name().map_or_else(String::new, |n| n.to_string_lossy().to_lowercase());
    let mut parts = name.rsplit('.');
    let ext = parts.next().unwrap_or("");
    let inner = parts.next().unwrap_or("");
    if PACKED.contains(&ext) {
        return false;
    }
    let suspicious = match magic_ok(ext, head) {
        Some(ok) => !ok,
        // Extensión añadida encima de un documento: informe.docx.bloqueado
        None => magic_ok(inner, head).is_some(),
    };
    suspicious && entropy(head) > 7.2
}

#[derive(Default)]
pub struct Detector {
    encrypted: HashMap<PathBuf, u64>,
    removed: VecDeque<u64>,
    last: [Option<u64>; 2],
}

impl Detector {
    /// `head`: primeros bytes del archivo escrito (vacío si fue borrado).
    pub fn observe(&mut self, path: &Path, change: Change, head: &[u8], now: u64) -> Option<Signal> {
        let fresh = |t: u64| now.saturating_sub(t) <= WINDOW_MS;
        match change {
            Change::Written => {
                if !looks_encrypted(path, head) {
                    return None;
                }
                self.encrypted.retain(|_, t| fresh(*t));
                self.encrypted.insert(path.to_path_buf(), now);
                if self.encrypted.len() < ENCRYPTED_LIMIT {
                    return None;
                }
                self.emit(Signal::Encryption, now)
            }
            Change::Removed => {
                self.removed.push_back(now);
                while self.removed.front().is_some_and(|&t| !fresh(t)) {
                    self.removed.pop_front();
                }
                if self.removed.len() < REMOVED_LIMIT {
                    return None;
                }
                self.emit(Signal::MassRemoval, now)
            }
        }
    }

    fn emit(&mut self, signal: Signal, now: u64) -> Option<Signal> {
        let slot = &mut self.last[signal as usize];
        if slot.is_some_and(|t| now.saturating_sub(t) < COOLDOWN_MS) {
            return None;
        }
        *slot = Some(now);
        Some(signal)
    }
}
