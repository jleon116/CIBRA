mod protection;

use cibra_scanner as scanner;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
struct ScanState {
    running: AtomicBool,
    cancel: Arc<AtomicBool>,
}

#[derive(Serialize)]
struct DeviceInfo {
    name: String,
    platform: &'static str,
}

#[tauri::command]
async fn scan_path(app: AppHandle, state: State<'_, ScanState>, edr: State<'_, protection::Protection>, path: String) -> Result<scanner::Summary, String> {
    let root = PathBuf::from(path);
    if !root.exists() {
        return Err("No encontramos ese archivo o carpeta.".into());
    }
    if state.running.swap(true, Ordering::SeqCst) {
        return Err("Ya hay un escaneo en curso.".into());
    }
    state.cancel.store(false, Ordering::SeqCst);
    let cancel = state.cancel.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        scanner::scan(&root, &cancel, |progress| {
            let _ = app.emit("scan-progress", progress);
        })
    })
    .await;
    state.running.store(false, Ordering::SeqCst);
    let summary: scanner::Summary = result.map_err(|_| "El escaneo se interrumpió.".to_string())?;
    // Lo encontrado se puede poner en cuarentena (incluye lo que la nube confirme después).
    for path in summary.findings.iter().map(|f| &f.path).chain(summary.candidates.iter().map(|c| &c.path)) {
        edr.flagged.add_path(path);
    }
    Ok(summary)
}

#[tauri::command]
fn cancel_scan(state: State<'_, ScanState>) {
    state.cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
fn eicar_self_test() -> Result<scanner::Finding, String> {
    scanner::eicar_self_test().ok_or_else(|| "El motor no detectó la muestra.".into())
}

#[tauri::command]
fn create_samples(app: AppHandle) -> Result<String, String> {
    let documents = app.path().document_dir().map_err(|e| e.to_string())?;
    scanner::create_samples(&documents)
        .map(|dir| dir.to_string_lossy().into_owned())
        .map_err(|e| format!("No se pudieron crear los archivos: {e}"))
}

/// Guarda la exportación de datos (Ley 1581) donde el usuario elija.
#[tauri::command]
async fn save_export(app: AppHandle, contents: String) -> Result<bool, String> {
    let Some(target) = app.dialog().file().set_file_name("mis-datos-cibra.json").add_filter("JSON", &["json"]).blocking_save_file() else {
        return Ok(false);
    };
    let path = target.into_path().map_err(|e| e.to_string())?;
    std::fs::write(path, contents).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn device_info() -> DeviceInfo {
    let platform = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "macos" } else { "linux" };
    let name = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "Mi equipo".into());
    DeviceInfo { name: name.chars().take(80).collect(), platform }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(ScanState::default())
        .manage(protection::Protection::default())
        .invoke_handler(tauri::generate_handler![
            scan_path, cancel_scan, eicar_self_test, create_samples, save_export, device_info,
            protection::edr_start, protection::edr_stop, protection::edr_terminate,
            protection::quarantine_file, protection::quarantine_list, protection::quarantine_restore,
            protection::simulate_attack
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar Cibra");
}
