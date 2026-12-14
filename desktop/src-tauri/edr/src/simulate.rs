//! Simulacro inofensivo de ransomware: solo toca archivos que él mismo acaba de crear.

use sha2::{Digest, Sha256};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Bytes de apariencia aleatoria, como los de un archivo cifrado.
pub fn noise(seed: u64, len: usize) -> Vec<u8> {
    let mut block = Sha256::digest(seed.to_le_bytes()).to_vec();
    let mut out = Vec::with_capacity(len + block.len());
    while out.len() < len {
        out.extend_from_slice(&block);
        block = Sha256::digest(&block).to_vec();
    }
    out.truncate(len);
    out
}

/// Crea documentos de mentira en una carpeta nueva dentro de `base` y luego los "cifra".
pub fn run(base: &Path) -> io::Result<PathBuf> {
    let dir = base.join(format!("Cibra-Simulacro-{}", crate::now_ms()));
    fs::create_dir(&dir)?;
    let files: Vec<PathBuf> = (0..20).map(|i| dir.join(format!("informe-{i:02}.txt"))).collect();
    for file in &files {
        fs::write(file, "Documento de prueba de Cibra. Se puede borrar.\n".repeat(30))?;
    }
    std::thread::sleep(std::time::Duration::from_millis(500));
    for (i, file) in files.iter().enumerate() {
        fs::write(file, noise(i as u64, 2048))?;
    }
    Ok(dir)
}
