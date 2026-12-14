use cibra_edr::activity::{entropy, looks_encrypted, Change, Detector, Signal};
use cibra_edr::monitor::{self, Config, CANARY_NAME};
use cibra_edr::persistence::{self, Entry};
use cibra_edr::processes::{assess, terminate, Table};
use cibra_edr::quarantine::Quarantine;
use cibra_edr::{file_sha256, location_of, simulate, Alert};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// Carpeta propia de cada prueba. Se usa `target/` para que no cuente como "temp".
fn workspace(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn with_magic(magic: &[u8], seed: u64) -> Vec<u8> {
    [magic, &simulate::noise(seed, 2048)].concat()
}

#[test]
fn distingue_cifrado_de_archivos_normales_y_comprimidos() {
    let random = simulate::noise(1, 4096);
    assert!(entropy(&random) > 7.5);
    assert!(looks_encrypted(Path::new("a.txt"), &random));
    assert!(looks_encrypted(Path::new("informe.docx"), &random));
    assert!(looks_encrypted(Path::new("informe.docx.bloqueado"), &random));
    // Formatos comprimidos legítimos: alta entropía pero firma correcta.
    assert!(!looks_encrypted(Path::new("foto.jpg"), &with_magic(b"\xff\xd8\xff", 2)));
    assert!(!looks_encrypted(Path::new("informe.docx"), &with_magic(b"PK", 3)));
    assert!(!looks_encrypted(Path::new("nota.txt"), "texto normal ".repeat(100).as_bytes()));
    assert!(!looks_encrypted(Path::new("datos.bin"), &random));
    assert!(!looks_encrypted(Path::new("datos.json.gz"), &random));
    assert!(!looks_encrypted(Path::new("manual.pdf.crdownload"), &random));
    assert!(!looks_encrypted(Path::new("corto.txt"), &random[..100]));
}

#[test]
fn solo_alerta_con_rafaga_y_no_repite() {
    let random = simulate::noise(4, 4096);
    let mut detector = Detector::default();
    let path = |i: usize| PathBuf::from(format!("doc{i}.pdf"));
    // Despacio (un archivo cada 5 s) nunca llega al límite.
    for i in 0..30 {
        assert_eq!(detector.observe(&path(i), Change::Written, &random, i as u64 * 5_000), None);
    }
    // El mismo archivo guardado muchas veces cuenta una sola vez.
    for i in 0..50 {
        assert_eq!(detector.observe(&path(0), Change::Written, &random, 500_000 + i), None);
    }
    let signals: Vec<_> = (0..40).filter_map(|i| detector.observe(&path(i), Change::Written, &random, 900_000 + i as u64)).collect();
    assert_eq!(signals, [Signal::Encryption]);
    let removals: Vec<_> = (0..250).filter_map(|i| detector.observe(&path(i), Change::Removed, &[], 2_000_000 + i as u64)).collect();
    assert_eq!(removals, [Signal::MassRemoval]);
}

#[test]
fn reglas_de_procesos_y_ubicaciones() {
    let rule = |p: &str| assess(Path::new(p)).map(|r| r.0);
    assert_eq!(rule(r"C:\Users\x\AppData\Roaming\svchost.exe"), Some("SYSTEM_IMPERSONATION"));
    assert_eq!(rule(r"C:\Windows\System32\svchost.exe"), None);
    assert_eq!(rule(r"C:\Users\x\Downloads\factura.pdf.exe"), Some("DOUBLE_EXTENSION_PROCESS"));
    assert_eq!(rule(r"C:\Users\x\AppData\Local\Temp\a.exe"), Some("TEMP_EXECUTABLE"));
    assert_eq!(rule(r"C:\Users\x\AppData\Local\Programs\Editor\editor.exe"), None);
    assert_eq!(location_of(Path::new(r"C:\Program Files\App\a.exe")), "program_files");
    assert_eq!(location_of(Path::new(r"C:\Users\x\Documents\a.docx")), "documents");
}

#[test]
fn persistencia_nueva_y_peligrosa() {
    let entry = |command: &str| Entry { source: "run_key".into(), name: "a".into(), command: command.into() };
    let before = vec![entry("C:\\app.exe")];
    let after = vec![entry("C:\\app.exe"), entry("powershell -w hidden -enc AAAA")];
    assert_eq!(persistence::added(&before, &after), vec![after[1].clone()]);
    assert!(persistence::is_risky(&after[1].command));
    assert!(persistence::is_risky(r"C:\Users\x\AppData\Local\Temp\x.exe"));
    assert!(!persistence::is_risky(r#""C:\Program Files\OneDrive\OneDrive.exe" /background"#));

    let xml = "<Tasks>\n<!-- \\Microsoft\\Windows\\X -->\n<Task><Command>a.exe</Command></Task>\n<!-- \\Mia -->\n<Task><Command>b.exe</Command><Arguments>/s</Arguments></Task></Tasks>";
    let tasks = persistence::parse_tasks(xml);
    assert_eq!(tasks.len(), 1);
    assert_eq!((tasks[0].name.as_str(), tasks[0].command.as_str()), ("\\Mia", "b.exe /s"));

    let dir = workspace("programa con espacios");
    let program = dir.join("mi programa.exe");
    fs::write(&program, "x").unwrap();
    assert_eq!(persistence::program_of(&format!("{} --arranque", program.display())), Some(program.clone()));
    assert_eq!(persistence::program_of(&format!("\"{}\" -x", program.display())), Some(program));
    let _ = persistence::snapshot(); // no debe fallar en el sistema real
}

#[test]
fn cuarentena_mueve_neutraliza_y_restaura() {
    let dir = workspace("cuarentena");
    let file = dir.join("malo.bat");
    fs::write(&file, "echo hola").unwrap();
    let hash = file_sha256(&file).unwrap();
    let store = Quarantine::new(dir.join("boveda"));
    let item = store.add(&file).unwrap();
    assert!(!file.exists());
    assert_ne!(fs::read(dir.join("boveda").join(format!("{}.q", item.id))).unwrap(), b"echo hola");
    assert_eq!(store.list().len(), 1);
    assert!(store.restore("../../x").is_err());
    fs::write(&file, "otro").unwrap();
    assert!(store.restore(&item.id).is_err(), "no sobrescribe");
    fs::remove_file(&file).unwrap();
    store.restore(&item.id).unwrap();
    assert_eq!(file_sha256(&file).unwrap(), hash);
    assert!(store.list().is_empty());
    assert!(store.add(&dir).is_err());
    assert!(store.add(&std::env::current_exe().unwrap()).is_err(), "no se mueve a sí mismo");
}

#[test]
fn finaliza_un_proceso_real_y_protege_los_del_sistema() {
    let dir = workspace("proceso");
    #[cfg(windows)]
    let (system, args) = (r"C:\Windows\System32\ping.exe", ["-n", "60", "127.0.0.1"].as_slice());
    #[cfg(not(windows))]
    let (system, args) = ("/bin/sleep", ["60"].as_slice());
    let copy = dir.join(Path::new(system).file_name().unwrap());
    fs::copy(system, &copy).unwrap();

    let spawn = |program: &Path| Command::new(program).args(args).stdout(Stdio::null()).spawn().unwrap();
    let mut from_system = spawn(Path::new(system));
    let mut from_user = spawn(&copy);
    std::thread::sleep(Duration::from_millis(500));

    let mut table = Table::default();
    table.refresh();
    let all = table.all();
    let find = |pid: u32| all.iter().find(|p| p.pid == pid).expect("el proceso aparece").clone();

    let me = find(std::process::id());
    assert!(terminate(me.pid, me.started).is_err(), "no se finaliza a sí mismo");
    let system_process = find(from_system.id());
    assert!(terminate(system_process.pid, system_process.started).is_err(), "no toca programas del sistema");
    let target = find(from_user.id());
    assert!(terminate(target.pid, target.started + 1).is_err(), "otro arranque, otro proceso");
    terminate(target.pid, target.started).unwrap();
    assert!(!from_user.wait().unwrap().success());

    from_system.kill().unwrap();
    from_system.wait().unwrap();
}

fn wait_for(receiver: &mpsc::Receiver<Alert>, rule: &str) -> Alert {
    let limit = Instant::now() + Duration::from_secs(20);
    while Instant::now() < limit {
        if let Ok(alert) = receiver.recv_timeout(Duration::from_millis(200)) {
            if alert.rule == rule {
                return alert;
            }
        }
    }
    panic!("no llegó la alerta {rule}");
}

#[test]
fn vigilancia_real_detecta_el_simulacro_y_el_senuelo() {
    let dir = workspace("monitor");
    let folder = dir.join("Documents");
    fs::create_dir_all(&folder).unwrap();
    let (sender, receiver) = mpsc::channel();
    let handle = monitor::start(
        Config { folders: vec![folder.clone()], state_dir: dir.join("estado") },
        move |a| drop(sender.send(a)),
    ).unwrap();
    std::thread::sleep(Duration::from_secs(1));

    // Actividad normal: no debe alertar de ransomware.
    for i in 0..40 {
        fs::write(folder.join(format!("foto{i}.jpg")), with_magic(b"\xff\xd8\xff", i)).unwrap();
    }
    std::thread::sleep(Duration::from_secs(2));
    assert!(receiver.try_iter().all(|a| a.rule != "RANSOM_ENCRYPT" && a.rule != "CANARY"));

    let simulated = simulate::run(&folder).unwrap();
    let alert = wait_for(&receiver, "RANSOM_ENCRYPT");
    assert_eq!((alert.severity, alert.location), ("critical", "documents"));

    fs::remove_file(folder.join(CANARY_NAME)).unwrap();
    assert_eq!(wait_for(&receiver, "CANARY").severity, "critical");

    handle.stop(true);
    assert!(!folder.join(CANARY_NAME).exists());
    assert!(dir.join("estado/persistencia.json").exists());
    fs::remove_dir_all(simulated).unwrap();
}

/// En Windows real: lo que se agrega al registro y al programador de tareas aparece como nuevo.
#[cfg(windows)]
#[test]
fn windows_detecta_clave_run_y_tarea_programada_nuevas() {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let name = format!("CibraPrueba{}", std::process::id());
    let before = persistence::snapshot();
    let (run, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run").unwrap();
    run.set_value(&name, &"cmd.exe /c exit").unwrap();
    let schtasks = |args: &[&str]| Command::new("schtasks").args(args).stdout(Stdio::null()).status().unwrap().success();
    let created = schtasks(&["/create", "/tn", &name, "/tr", "cmd.exe /c exit", "/sc", "once", "/st", "23:59", "/f"]);
    let added = persistence::added(&before, &persistence::snapshot());
    // Se limpia antes de comprobar para no dejar rastro si algo falla.
    let _ = run.delete_value(&name);
    let _ = schtasks(&["/delete", "/tn", &name, "/f"]);

    assert!(added.iter().any(|e| e.source == "run_key" && e.name.ends_with(&name)), "clave Run: {added:?}");
    assert!(created, "no se pudo crear la tarea de prueba");
    assert!(added.iter().any(|e| e.source == "scheduled_task" && e.name.ends_with(&name)), "tarea: {added:?}");
}
