//! Hilo de vigilancia: une cambios de archivos, procesos y persistencia.

use crate::activity::{Change, Detector, Signal, HEAD};
use crate::persistence::{self, Entry};
use crate::processes::{assess, Table};
use crate::{location_of, now_ms, Alert, Target};
use notify::event::{EventKind, ModifyKind, RenameMode};
use notify::{RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

const PROCESS_EVERY: Duration = Duration::from_secs(5);
const PERSISTENCE_EVERY: Duration = Duration::from_secs(60);
pub const CANARY_NAME: &str = "000-cibra-senuelo-no-borrar.txt";
const CANARY_BODY: &str = "Archivo señuelo de Cibra. Si algo lo cambia, Cibra te avisa de un posible ransomware.\n";

pub struct Config {
    /// Carpetas personales que se vigilan.
    pub folders: Vec<PathBuf>,
    /// Donde se guarda la línea base de persistencia.
    pub state_dir: PathBuf,
}

pub struct Handle {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
    canaries: Vec<PathBuf>,
}

impl Handle {
    /// `remove_canaries`: la persona apagó la protección, se retiran los señuelos.
    pub fn stop(mut self, remove_canaries: bool) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
        if remove_canaries {
            for canary in &self.canaries {
                let _ = fs::remove_file(canary);
            }
        }
    }
}

fn create_canary(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::io::Write;
        use std::os::windows::fs::OpenOptionsExt;
        const HIDDEN: u32 = 0x2;
        let _ = fs::remove_file(path);
        fs::OpenOptions::new().write(true).create_new(true).attributes(HIDDEN).open(path)
            .and_then(|mut f| f.write_all(CANARY_BODY.as_bytes())).is_ok()
    }
    #[cfg(not(windows))]
    {
        fs::write(path, CANARY_BODY).is_ok()
    }
}

fn head_of(path: &Path) -> Vec<u8> {
    let mut head = Vec::new();
    if let Ok(file) = File::open(path) {
        let _ = file.take(HEAD as u64).read_to_end(&mut head);
    }
    head
}

fn alert(rule: &'static str, severity: &'static str, message: &str, path: Option<&Path>) -> Alert {
    Alert {
        rule,
        severity,
        message: message.into(),
        occurred_at_ms: now_ms(),
        sha256: path.and_then(|p| crate::file_sha256(p).ok()),
        location: path.map_or("other", location_of),
        path: path.map(|p| p.to_string_lossy().into_owned()),
        processes: Vec::new(),
    }
}

fn persistence_alert(entry: &Entry) -> Alert {
    let risky = persistence::is_risky(&entry.command);
    let program = persistence::program_of(&entry.command);
    let mut out = alert(
        if risky { "PERSISTENCE_RISKY" } else { "PERSISTENCE_NEW" },
        if risky { "high" } else { "medium" },
        &format!("Algo nuevo arrancará con el equipo: {}", entry.name),
        program.as_deref(),
    );
    out.location = "startup";
    out
}

/// Arranca la vigilancia. `emit` se llama desde el hilo de fondo.
pub fn start(config: Config, emit: impl Fn(Alert) + Send + 'static) -> Result<Handle, String> {
    let (sender, receiver) = mpsc::channel();
    let mut watcher = notify::recommended_watcher(sender).map_err(|e| e.to_string())?;
    let mut canaries = Vec::new();
    let mut watched = 0;
    for folder in &config.folders {
        if !folder.is_dir() {
            continue;
        }
        // El señuelo se crea antes de vigilar para no detectarse a sí mismo.
        let canary = folder.join(CANARY_NAME);
        if create_canary(&canary) {
            canaries.push(canary);
        }
        if watcher.watch(folder, RecursiveMode::Recursive).is_ok() {
            watched += 1;
        }
    }
    if watched == 0 {
        return Err("No se pudo vigilar ninguna carpeta.".into());
    }

    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    let traps: HashSet<PathBuf> = canaries.iter().cloned().collect();
    let baseline_file = config.state_dir.join("persistencia.json");

    let thread = thread::Builder::new().name("cibra-edr".into()).spawn(move || {
        let _watcher = watcher; // vive mientras viva el hilo
        let mut detector = Detector::default();
        let mut table = Table::default();
        let mut reported: HashSet<String> = HashSet::new();
        let mut tripped: HashMap<PathBuf, Instant> = HashMap::new();
        let mut writers: Vec<Target> = Vec::new();
        let mut processes_at: Option<Instant> = None;
        let mut persistence_at: Option<Instant> = None;
        let mut baseline: Option<Vec<Entry>> = fs::read(&baseline_file).ok().and_then(|b| serde_json::from_slice(&b).ok());

        // Posibles autores: lo que más escribe ahora y en la última revisión.
        let suspects = |table: &mut Table, recent: &[Target]| {
            table.refresh();
            let mut found = table.busy_writers();
            for w in recent {
                if found.len() < 3 && !found.contains(w) {
                    found.push(w.clone());
                }
            }
            found
        };

        while !flag.load(Ordering::SeqCst) {
            match receiver.recv_timeout(Duration::from_millis(250)) {
                Ok(Ok(event)) => {
                    let change = match event.kind {
                        EventKind::Remove(_) | EventKind::Modify(ModifyKind::Name(RenameMode::From)) => Some(Change::Removed),
                        EventKind::Create(_) | EventKind::Modify(_) => Some(Change::Written),
                        _ => None,
                    };
                    for path in event.paths.iter().filter(|_| change.is_some()) {
                        let change = change.unwrap_or(Change::Written);
                        if traps.contains(path) {
                            // Abrirlo o cambiar atributos no cuenta: solo perder su contenido.
                            let intact = fs::read(path).is_ok_and(|b| b == CANARY_BODY.as_bytes());
                            let recent = tripped.get(path).is_some_and(|t| t.elapsed() < Duration::from_secs(60));
                            if !intact && !recent {
                                tripped.insert(path.clone(), Instant::now());
                                let mut out = alert("CANARY", "critical", "Algo modificó o borró un archivo señuelo. Puede ser ransomware.", None);
                                out.location = "documents";
                                out.processes = suspects(&mut table, &writers);
                                emit(out);
                            }
                            continue;
                        }
                        let head = if change == Change::Written { head_of(path) } else { Vec::new() };
                        let Some(signal) = detector.observe(path, change, &head, now_ms()) else { continue };
                        let mut out = match signal {
                            Signal::Encryption => alert("RANSOM_ENCRYPT", "critical", "Muchos archivos se están cifrando muy rápido. Puede ser ransomware.", None),
                            Signal::MassRemoval => alert("MASS_CHANGE", "medium", "Se están borrando o renombrando muchos archivos.", None),
                        };
                        out.location = location_of(path);
                        out.processes = suspects(&mut table, &writers);
                        emit(out);
                    }
                }
                Ok(Err(_)) | Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => break,
            }

            if processes_at.is_none_or(|t| t.elapsed() >= PROCESS_EVERY) {
                processes_at = Some(Instant::now());
                table.refresh();
                writers = table.busy_writers();
                for target in table.all() {
                    let Some(path) = target.path.clone() else { continue };
                    let Some((rule, severity, message)) = assess(Path::new(&path)) else { continue };
                    if reported.insert(path.clone()) {
                        let mut out = alert(rule, severity, message, Some(Path::new(&path)));
                        out.processes = vec![target];
                        emit(out);
                    }
                }
            }

            if persistence_at.is_none_or(|t| t.elapsed() >= PERSISTENCE_EVERY) {
                persistence_at = Some(Instant::now());
                let current = persistence::snapshot();
                let fresh = match &baseline {
                    Some(before) => persistence::added(before, &current),
                    // Primera vez: se toma como normal, salvo lo que ya se ve peligroso.
                    None => current.iter().filter(|e| persistence::is_risky(&e.command)).cloned().collect(),
                };
                for entry in &fresh {
                    emit(persistence_alert(entry));
                }
                if let Ok(bytes) = serde_json::to_vec(&current) {
                    let _ = fs::create_dir_all(baseline_file.parent().unwrap_or(Path::new(".")));
                    let _ = fs::write(&baseline_file, bytes);
                }
                baseline = Some(current);
            }
        }
    }).map_err(|e| e.to_string())?;

    Ok(Handle { stop, thread: Some(thread), canaries })
}
