//! Cuarentena: el archivo se mueve, se vuelve inejecutable y se puede restaurar.

use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

const KEY: u8 = 0xA5;
const MAX_SIZE: u64 = 200 * 1024 * 1024;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Item {
    pub id: String,
    pub original_path: String,
    pub sha256: String,
    pub quarantined_at_ms: u64,
}

/// Copia invirtiendo bits: lo guardado no se puede ejecutar y la misma operación lo recupera.
fn mask(from: &Path, to: &Path) -> io::Result<()> {
    let mut input = File::open(from)?;
    let mut output = OpenOptions::new().write(true).create_new(true).open(to)?;
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let read = input.read(&mut buffer)?;
        if read == 0 {
            return output.sync_all();
        }
        for byte in &mut buffer[..read] {
            *byte ^= KEY;
        }
        output.write_all(&buffer[..read])?;
    }
}

pub struct Quarantine {
    dir: PathBuf,
}

impl Quarantine {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    pub fn add(&self, path: &Path) -> Result<Item, String> {
        let meta = fs::symlink_metadata(path).map_err(|_| "Ese archivo ya no existe.".to_string())?;
        if !meta.is_file() {
            return Err("Solo se pueden poner en cuarentena archivos.".into());
        }
        if meta.len() > MAX_SIZE {
            return Err("El archivo es demasiado grande para la cuarentena.".into());
        }
        let real = path.canonicalize().map_err(|e| e.to_string())?;
        let own = std::env::current_exe().ok().and_then(|p| p.canonicalize().ok());
        if matches!(crate::location_of(&real), "system" | "program_files") || Some(&real) == own.as_ref() {
            return Err("Cibra no mueve archivos del sistema ni de programas instalados.".into());
        }
        fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        let sha256 = crate::file_sha256(path).map_err(|e| format!("No se pudo leer: {e}"))?;
        let now = crate::now_ms();
        let id = format!("{now:x}{}", &sha256[..16]);
        let item = Item { id: id.clone(), original_path: path.to_string_lossy().into_owned(), sha256, quarantined_at_ms: now };
        let blob = self.dir.join(format!("{id}.q"));
        let info = self.dir.join(format!("{id}.json"));
        let stored = mask(path, &blob)
            .and_then(|()| fs::write(&info, serde_json::to_vec(&item)?))
            .and_then(|()| fs::remove_file(path));
        if let Err(e) = stored {
            let _ = fs::remove_file(blob);
            let _ = fs::remove_file(info);
            return Err(format!("No se pudo mover. Si el programa está abierto, finalízalo primero. ({e})"));
        }
        Ok(item)
    }

    pub fn list(&self) -> Vec<Item> {
        let Ok(read) = fs::read_dir(&self.dir) else { return Vec::new() };
        let mut items: Vec<Item> = read.filter_map(Result::ok)
            .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
            .filter_map(|e| serde_json::from_slice(&fs::read(e.path()).ok()?).ok())
            .collect();
        items.sort_by_key(|i| std::cmp::Reverse(i.quarantined_at_ms));
        items
    }

    pub fn restore(&self, id: &str) -> Result<String, String> {
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err("Identificador no válido.".into());
        }
        let item = self.list().into_iter().find(|i| i.id == id).ok_or("Ese archivo no está en cuarentena.")?;
        let target = Path::new(&item.original_path);
        if target.exists() {
            return Err("Ya existe un archivo con ese nombre en la ubicación original.".into());
        }
        let blob = self.dir.join(format!("{id}.q"));
        mask(&blob, target).map_err(|e| format!("No se pudo restaurar: {e}"))?;
        if crate::file_sha256(target).ok().as_deref() != Some(item.sha256.as_str()) {
            let _ = fs::remove_file(target);
            return Err("La copia en cuarentena está dañada.".into());
        }
        let _ = fs::remove_file(blob);
        let _ = fs::remove_file(self.dir.join(format!("{id}.json")));
        Ok(item.original_path)
    }
}
