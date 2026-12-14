//! EDR ligero de Cibra: vigila cambios masivos de archivos, procesos y persistencia.
//! Detecta y avisa; finalizar un proceso o poner en cuarentena siempre lo decide la persona.

pub mod activity;
pub mod monitor;
pub mod persistence;
pub mod processes;
pub mod quarantine;
pub mod simulate;

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{self, Read};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

/// Proceso que la persona puede decidir finalizar.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Target {
    pub pid: u32,
    /// Hora de arranque: evita finalizar otro proceso que reutilice el mismo número.
    pub started: u64,
    pub name: String,
    pub path: Option<String>,
}

/// Alerta estructurada. `message`, `path` y `processes` se quedan en el equipo.
#[derive(Serialize, Clone, Debug)]
pub struct Alert {
    pub rule: &'static str,
    pub severity: &'static str,
    pub message: String,
    pub occurred_at_ms: u64,
    pub sha256: Option<String>,
    /// Tipo de carpeta, nunca la ruta.
    pub location: &'static str,
    pub path: Option<String>,
    pub processes: Vec<Target>,
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

pub(crate) fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// SHA-256 por bloques. Los archivos enormes se omiten para no gastar CPU.
pub fn file_sha256(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    if file.metadata()?.len() > 200 * 1024 * 1024 {
        return Err(io::Error::other("archivo demasiado grande"));
    }
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        match file.read(&mut buffer)? {
            0 => break,
            n => hasher.update(&buffer[..n]),
        }
    }
    Ok(hex(&hasher.finalize()))
}

/// Clasifica una ruta en un tipo de carpeta.
pub fn location_of(path: &Path) -> &'static str {
    let p = path.to_string_lossy().to_lowercase().replace('\\', "/");
    let has = |needle: &str| p.contains(needle);
    if has("/start menu/programs/startup/") {
        "startup"
    } else if has("/appdata/local/temp/") || has("/windows/temp/") || p.starts_with("/tmp/") {
        "temp"
    } else if has("/downloads/") || has("/descargas/") {
        "downloads"
    } else if has("/documents/") || has("/documentos/") || has("/desktop/") || has("/pictures/") {
        "documents"
    } else if has("/appdata/") {
        "appdata"
    } else if has("/program files") || has("/applications/") {
        "program_files"
    } else if has("/windows/") || p.starts_with("/bin/") || p.starts_with("/usr/") || p.starts_with("/system/") {
        "system"
    } else {
        "other"
    }
}
