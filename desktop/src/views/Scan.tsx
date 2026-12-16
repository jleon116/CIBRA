import { open } from '@tauri-apps/plugin-dialog';
import { useEffect, useState } from 'react';
import { Confirm } from '../components/Confirm.tsx';
import { Abeja, animoDe } from '../components/Abeja.tsx';
import { explain, recordScan, remoteCheckFiles } from '../lib/cloud.ts';
import {
  cancelScan, createSamples, eicarSelfTest, inApp, onScanProgress, scanPath,
  type Finding, type Progress, type ScanSummary,
} from '../lib/native.ts';
import { quarantineFile } from '../lib/edr.ts';

export function Scan() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [summary, setSummary] = useState<ScanSummary | null>(null);
  const [demo, setDemo] = useState<Finding | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!inApp) return;
    const stop = onScanProgress(setProgress);
    return () => void stop.then((unlisten) => unlisten());
  }, []);

  async function run(path: string, type: 'file' | 'folder') {
    setBusy(true);
    setSummary(null);
    setDemo(null);
    setProgress(null);
    try {
      const result = await scanPath(path);
      const fromCloud = await remoteCheckFiles(result.candidates);
      const flagged = new Set(fromCloud.map((f) => f.path));
      result.findings = [...fromCloud, ...result.findings.filter((f) => !flagged.has(f.path))];
      setSummary(result);
      if (!result.cancelled) await recordScan(result, type);
    } catch (e) {
      setNote(explain(e));
    } finally {
      setBusy(false);
    }
  }

  async function pick(type: 'file' | 'folder') {
    setNote('');
    const path = await open({ directory: type === 'folder', multiple: false });
    if (path) await run(path, type);
  }

  async function samples() {
    setNote('');
    try {
      const dir = await createSamples();
      setNote(`Archivos de prueba creados en ${dir}`);
      await run(dir, 'folder');
    } catch (e) {
      setNote(explain(e));
    }
  }

  const findings = demo ? [demo] : (summary?.findings ?? []);
  const status = busy ? 'unknown'
    : findings.some((f) => f.severity === 'malicious') ? 'at_risk'
      : findings.length ? 'attention' : summary ? 'protected' : 'unknown';

  return (
    <>
      <header className="hero">
        <Abeja animo={animoDe(status)} size={200} volando={busy} />
        <div className="stack">
          <h1>{busy ? 'Revisando…' : 'Escanear'}</h1>
          <p>Los archivos se analizan aquí. A internet solo viaja la huella (hash) de programas, scripts y hallazgos.</p>
          <div className="buttons">
            {busy ? (
              <button onClick={() => void cancelScan()}>Detener</button>
            ) : (
              <>
                <button disabled={!inApp} onClick={() => pick('folder')}>Escanear carpeta</button>
                <button disabled={!inApp} className="quiet" onClick={() => pick('file')}>Escanear archivo</button>
              </>
            )}
          </div>
        </div>
      </header>

      {busy && progress && (
        <p role="status">
          {progress.files_scanned} archivos, {progress.findings} hallazgos
          <span className="path">{progress.current}</span>
        </p>
      )}
      {note && <p className="path" role="status">{note}</p>}

      {(summary || demo) && !busy && (
        <section>
          <h2>{findings.length ? `${findings.length} hallazgo(s)` : 'No encontramos amenazas'}</h2>
          {summary && !demo && (
            <p className="muted">
              {summary.files_scanned} archivos en {(summary.duration_ms / 1000).toFixed(1)} s
              {summary.files_skipped > 0 && `. ${summary.files_skipped} omitidos (sin permiso, muy grandes o solo en la nube)`}
              {summary.cancelled && '. Escaneo detenido antes de terminar'}.
            </p>
          )}
          {findings.map((f) => (
            <article key={f.path} className={`verdict ${f.severity}`}>
              <h3>{f.severity === 'malicious' ? 'Amenaza' : 'Sospechoso'}</h3>
              <p>{f.message}</p>
              <p className="path">{f.path}</p>
              <p className="path muted">SHA-256: {f.sha256}</p>
              {!demo && (
                <Confirm
                  label="Poner en cuarentena"
                  question="El archivo se mueve y deja de poder ejecutarse. Puedes restaurarlo desde Protección."
                  onConfirm={async () => {
                    try {
                      await quarantineFile(f.path);
                      setSummary((s) => s && { ...s, findings: s.findings.filter((other) => other.path !== f.path) });
                      setNote(`En cuarentena: ${f.path}`);
                    } catch (e) {
                      setNote(explain(e));
                    }
                  }}
                />
              )}
            </article>
          ))}
          {findings.length > 0 && !demo && <p>Cibra no borra nada. Si no reconoces un archivo, no lo abras: ponlo en cuarentena.</p>}
        </section>
      )}

      <section>
        <h2>Comprueba que funciona</h2>
        <p>Son pruebas inofensivas. EICAR se analiza en memoria porque Windows Defender borraría el archivo antes.</p>
        <div className="buttons">
          <button className="quiet" disabled={!inApp || busy} onClick={async () => { setSummary(null); setDemo(await eicarSelfTest()); }}>
            Probar detección EICAR
          </button>
          <button className="quiet" disabled={!inApp || busy} onClick={samples}>Crear y escanear archivos de prueba</button>
        </div>
      </section>
    </>
  );
}
