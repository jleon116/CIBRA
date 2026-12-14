//! Procesos: reglas sobre el ejecutable y finalización segura.

use crate::{location_of, Target};
use std::path::Path;
use sysinfo::{Pid, Process, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// Nombres de Windows que el malware suele imitar.
const SYSTEM_NAMES: &[&str] = &["svchost.exe", "lsass.exe", "csrss.exe", "winlogon.exe", "services.exe", "smss.exe", "explorer.exe", "wininit.exe"];
/// Nunca se finalizan: cerrarlos tumba la sesión o la protección del sistema.
const PROTECTED: &[&str] = &["system", "registry", "dwm.exe", "msmpeng.exe", "launchd", "systemd", "cibra.exe", "cibra"];
const DOCUMENT_EXT: &[&str] = &["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "jpg", "jpeg", "png", "gif", "mp3", "mp4"];
const PROGRAM_EXT: &[&str] = &["exe", "scr", "com", "pif"];
/// Bytes escritos entre dos revisiones para considerar un proceso como posible autor.
const BUSY_WRITE: u64 = 2 * 1024 * 1024;

/// Regla que cumple un ejecutable: (código, gravedad, explicación).
pub fn assess(path: &Path) -> Option<(&'static str, &'static str, &'static str)> {
    let full = path.to_string_lossy().to_lowercase().replace('\\', "/");
    let name = full.rsplit('/').next().unwrap_or("");
    if name.contains('\u{202e}') {
        return Some(("RTLO_PROCESS", "high", "Un programa en ejecución oculta su extensión real con un carácter invisible."));
    }
    if SYSTEM_NAMES.contains(&name) && !full.contains("/windows/") {
        return Some(("SYSTEM_IMPERSONATION", "high", "Un programa se hace pasar por un componente de Windows desde otra carpeta."));
    }
    let mut parts = name.rsplit('.');
    let ext = parts.next().unwrap_or("");
    let inner = parts.next().unwrap_or("").trim();
    if PROGRAM_EXT.contains(&ext) && DOCUMENT_EXT.contains(&inner) {
        return Some(("DOUBLE_EXTENSION_PROCESS", "high", "Se está ejecutando un programa disfrazado de documento o imagen."));
    }
    if location_of(path) == "temp" {
        return Some(("TEMP_EXECUTABLE", "low", "Un programa se ejecuta desde la carpeta temporal. Es normal durante una instalación."));
    }
    None
}

fn is_protected(process: &Process) -> bool {
    let pid = process.pid().as_u32();
    if pid <= 4 || pid == std::process::id() {
        return true;
    }
    let name = process.name().to_string_lossy().to_lowercase();
    let exe = process.exe();
    if exe.is_some_and(|e| location_of(e) == "system") || PROTECTED.contains(&name.as_str()) {
        return true;
    }
    // Un impostor con nombre de sistema fuera de Windows sí se puede finalizar.
    SYSTEM_NAMES.contains(&name.as_str()) && exe.is_none_or(|e| assess(e).is_none_or(|r| r.0 != "SYSTEM_IMPERSONATION"))
}

fn target(p: &Process) -> Target {
    Target {
        pid: p.pid().as_u32(),
        started: p.start_time(),
        name: p.name().to_string_lossy().into_owned(),
        path: p.exe().map(|e| e.to_string_lossy().into_owned()),
    }
}

pub struct Table {
    /// `None` si el sistema no permite consultar procesos.
    system: Option<System>,
}

impl Default for Table {
    fn default() -> Self {
        Self { system: System::new().ok() }
    }
}

impl Table {
    pub fn refresh(&mut self) {
        let what = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet).with_disk_usage().without_tasks();
        if let Some(system) = self.system.as_mut() {
            system.refresh_processes_specifics(ProcessesToUpdate::All, true, what);
        }
    }

    fn processes(&self) -> impl Iterator<Item = &Process> {
        self.system.iter().flat_map(|s| s.processes().values())
    }

    pub fn all(&self) -> Vec<Target> {
        self.processes().map(target).collect()
    }

    /// Los que más escribieron desde la revisión anterior: candidatos, no culpables seguros.
    pub fn busy_writers(&self) -> Vec<Target> {
        let mut writers: Vec<_> = self.processes()
            .filter(|p| p.disk_usage().written_bytes >= BUSY_WRITE && !is_protected(p))
            .collect();
        writers.sort_by_key(|p| std::cmp::Reverse(p.disk_usage().written_bytes));
        writers.into_iter().take(3).map(target).collect()
    }
}

/// Finaliza un proceso solo si sigue siendo el mismo de la alerta.
pub fn terminate(pid: u32, started: u64) -> Result<(), String> {
    let mut table = Table::default();
    table.refresh();
    let Some(process) = table.system.as_ref().and_then(|s| s.process(Pid::from_u32(pid))) else {
        return Err("Ese proceso ya no está en ejecución.".into());
    };
    if process.start_time() != started {
        return Err("Ese proceso ya terminó.".into());
    }
    if is_protected(process) {
        return Err("Cibra no finaliza componentes del sistema.".into());
    }
    if process.kill() {
        Ok(())
    } else {
        Err("El sistema no permitió finalizarlo. Puede requerir permisos de administrador.".into())
    }
}
