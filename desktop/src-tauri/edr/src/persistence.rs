//! Qué arranca solo con el equipo: claves Run, carpeta de Inicio, tareas programadas y LaunchAgents.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Entry {
    /// run_key · startup_folder · scheduled_task · launch_agent
    pub source: String,
    pub name: String,
    pub command: String,
}

/// Entradas nuevas o cuyo comando cambió.
pub fn added(before: &[Entry], after: &[Entry]) -> Vec<Entry> {
    after.iter().filter(|e| !before.contains(e)).cloned().collect()
}

/// ¿El comando tiene rasgos propios de malware?
pub fn is_risky(command: &str) -> bool {
    let c = command.to_lowercase().replace('\\', "/");
    let has = |needles: &[&str]| needles.iter().any(|n| c.contains(n));
    has(&["/appdata/local/temp/", "%temp%", "/users/public/"])
        || (has(&["powershell", "pwsh"]) && has(&[" -enc", "-encodedcommand", "frombase64string", "downloadstring", "-windowstyle hidden", " -w hidden"]))
        || has(&["mshta ", "mshta.exe", "regsvr32 /s /i:http", "bitsadmin /transfer", "certutil -urlcache"])
}

/// Extrae (nombre, comando) de la salida XML de `schtasks /query /xml`.
pub fn parse_tasks(xml: &str) -> Vec<Entry> {
    fn between(text: &str, open: &str, close: &str) -> Option<String> {
        let start = text.find(open)? + open.len();
        let end = start + text[start..].find(close)?;
        Some(text[start..end].trim().to_string())
    }
    xml.split("<!-- ").skip(1).filter_map(|block| {
        let name = block[..block.find(" -->")?].trim().to_string();
        // Las tareas propias de Windows son cientos y cambian con cada actualización.
        if name.starts_with("\\Microsoft\\") {
            return None;
        }
        let program = between(block, "<Command>", "</Command>")?;
        let arguments = between(block, "<Arguments>", "</Arguments>").unwrap_or_default();
        Some(Entry { source: "scheduled_task".into(), name, command: format!("{program} {arguments}").trim().to_string() })
    }).collect()
}

/// Ejecutable al que apunta un comando, si existe en disco.
pub fn program_of(command: &str) -> Option<PathBuf> {
    let command = command.trim();
    if let Some(rest) = command.strip_prefix('"') {
        let path = Path::new(&rest[..rest.find('"')?]);
        return path.is_file().then(|| path.to_path_buf());
    }
    // Sin comillas puede haber espacios en la ruta: se prueba el prefijo más largo.
    let mut end = command.len();
    loop {
        let path = Path::new(&command[..end]);
        if path.is_file() {
            return Some(path.to_path_buf());
        }
        end = command[..end].rfind(' ')?;
    }
}

fn folder_entries(dir: &Path, source: &str) -> Vec<Entry> {
    let Ok(read) = std::fs::read_dir(dir) else { return Vec::new() };
    read.filter_map(Result::ok)
        .filter(|e| e.path().is_file())
        .map(|e| (e.file_name().to_string_lossy().into_owned(), e.path()))
        .filter(|(name, _)| !name.eq_ignore_ascii_case("desktop.ini"))
        .map(|(name, path)| Entry { source: source.into(), name, command: path.to_string_lossy().into_owned() })
        .collect()
}

#[cfg(windows)]
pub fn snapshot() -> Vec<Entry> {
    use std::os::windows::process::CommandExt;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    const KEYS: &[&str] = &[
        r"Software\Microsoft\Windows\CurrentVersion\Run",
        r"Software\Microsoft\Windows\CurrentVersion\RunOnce",
        r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run",
    ];
    let mut out = Vec::new();
    for (hive, label) in [(HKEY_CURRENT_USER, "HKCU"), (HKEY_LOCAL_MACHINE, "HKLM")] {
        for path in KEYS {
            let Ok(key) = RegKey::predef(hive).open_subkey_with_flags(path, KEY_READ) else { continue };
            for (name, _) in key.enum_values().filter_map(Result::ok) {
                if let Ok(command) = key.get_value::<String, _>(&name) {
                    out.push(Entry { source: "run_key".into(), name: format!("{label}\\{path}\\{name}"), command });
                }
            }
        }
    }
    for var in ["APPDATA", "ProgramData"] {
        if let Ok(base) = std::env::var(var) {
            let dir = Path::new(&base).join(r"Microsoft\Windows\Start Menu\Programs\Startup");
            out.extend(folder_entries(&dir, "startup_folder"));
        }
    }
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    if let Ok(result) = std::process::Command::new("schtasks").args(["/query", "/xml"]).creation_flags(CREATE_NO_WINDOW).output() {
        out.extend(parse_tasks(&String::from_utf8_lossy(&result.stdout)));
    }
    out.sort();
    out
}

#[cfg(not(windows))]
pub fn snapshot() -> Vec<Entry> {
    let mut out = Vec::new();
    if let Ok(home) = std::env::var("HOME") {
        out.extend(folder_entries(&Path::new(&home).join("Library/LaunchAgents"), "launch_agent"));
        out.extend(folder_entries(&Path::new(&home).join(".config/autostart"), "launch_agent"));
    }
    out.sort();
    out
}
