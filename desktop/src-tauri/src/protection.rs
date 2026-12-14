//! Comandos del EDR. La interfaz solo puede actuar sobre lo que Cibra señaló antes.

use cibra_edr::monitor::{self, Config, Handle};
use cibra_edr::quarantine::{Item, Quarantine};
use cibra_edr::{processes, simulate, Alert};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct Flagged {
    paths: Mutex<HashSet<String>>,
    processes: Mutex<HashSet<(u32, u64)>>,
}

impl Flagged {
    pub fn add_path(&self, path: &str) {
        self.paths.lock().unwrap_or_else(PoisonError::into_inner).insert(path.to_string());
    }

    fn add(&self, alert: &Alert) {
        if let Some(path) = &alert.path {
            self.add_path(path);
        }
        let mut processes = self.processes.lock().unwrap_or_else(PoisonError::into_inner);
        for p in &alert.processes {
            processes.insert((p.pid, p.started));
            if let Some(path) = &p.path {
                self.add_path(path);
            }
        }
    }
}

#[derive(Default)]
pub struct Protection {
    monitor: Mutex<Option<Handle>>,
    pub flagged: Arc<Flagged>,
}

fn vault(app: &AppHandle) -> Result<Quarantine, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(Quarantine::new(dir.join("cuarentena")))
}

fn personal_folders(app: &AppHandle) -> Vec<PathBuf> {
    let paths = app.path();
    [paths.document_dir(), paths.desktop_dir(), paths.picture_dir(), paths.download_dir()]
        .into_iter()
        .filter_map(Result::ok)
        .collect()
}

#[tauri::command]
pub async fn edr_start(app: AppHandle, state: State<'_, Protection>) -> Result<(), String> {
    let mut slot = state.monitor.lock().unwrap_or_else(PoisonError::into_inner);
    if slot.is_some() {
        return Ok(());
    }
    let state_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let flagged = state.flagged.clone();
    let events = app.clone();
    let handle = monitor::start(Config { folders: personal_folders(&app), state_dir }, move |alert| {
        flagged.add(&alert);
        let _ = events.emit("edr-alert", alert);
    })?;
    *slot = Some(handle);
    Ok(())
}

#[tauri::command]
pub async fn edr_stop(state: State<'_, Protection>) -> Result<(), String> {
    let handle = state.monitor.lock().unwrap_or_else(PoisonError::into_inner).take();
    if let Some(handle) = handle {
        handle.stop(true);
    }
    Ok(())
}

#[tauri::command]
pub async fn edr_terminate(state: State<'_, Protection>, pid: u32, started: u64) -> Result<(), String> {
    if !state.flagged.processes.lock().unwrap_or_else(PoisonError::into_inner).contains(&(pid, started)) {
        return Err("Ese proceso no hace parte de ninguna alerta.".into());
    }
    processes::terminate(pid, started)
}

#[tauri::command]
pub async fn quarantine_file(app: AppHandle, state: State<'_, Protection>, path: String) -> Result<Item, String> {
    if !state.flagged.paths.lock().unwrap_or_else(PoisonError::into_inner).contains(&path) {
        return Err("Cibra no ha señalado ese archivo.".into());
    }
    vault(&app)?.add(&PathBuf::from(path))
}

#[tauri::command]
pub async fn quarantine_list(app: AppHandle) -> Result<Vec<Item>, String> {
    Ok(vault(&app)?.list())
}

#[tauri::command]
pub async fn quarantine_restore(app: AppHandle, id: String) -> Result<String, String> {
    vault(&app)?.restore(&id)
}

/// Simulacro inofensivo dentro de Documentos. Devuelve la carpeta creada.
#[tauri::command]
pub async fn simulate_attack(app: AppHandle) -> Result<String, String> {
    let documents = app.path().document_dir().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || simulate::run(&documents))
        .await
        .map_err(|e| e.to_string())?
        .map(|dir| dir.to_string_lossy().into_owned())
        .map_err(|e| format!("No se pudo crear el simulacro: {e}"))
}
