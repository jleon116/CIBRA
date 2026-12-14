import { useCallback, useEffect, useState } from 'react';
import { Confirm } from '../components/Confirm.tsx';
import { explain } from '../lib/cloud.ts';
import {
  quarantineFile, quarantineList, quarantineRestore, simulateAttack, terminateProcess,
  type LocalAlert, type Quarantined, type useEdr,
} from '../lib/edr.ts';
import { inApp } from '../lib/native.ts';

const TONE = { critical: 'malicious', high: 'malicious', medium: 'suspicious', low: '' };
const LEVEL = { critical: 'Crítico', high: 'Alto', medium: 'Medio', low: 'Informativo' };

export function Protection({ edr }: { edr: ReturnType<typeof useEdr> }) {
  const [vault, setVault] = useState<Quarantined[]>([]);
  const [note, setNote] = useState('');

  const loadVault = useCallback(async () => {
    if (inApp) setVault(await quarantineList().catch(() => []));
  }, []);
  useEffect(() => void loadVault(), [loadVault]);

  async function run(action: () => Promise<unknown>, done: () => void) {
    setNote('');
    try {
      await action();
      done();
    } catch (e) {
      setNote(explain(e));
    }
    await loadVault();
  }

  const quarantine = (alert: LocalAlert, path: string) =>
    run(() => quarantineFile(path), () => edr.markDone(alert, 'Archivo en cuarentena', 'file_quarantined'));

  return (
    <>
      <h1>Protección en tiempo real</h1>
      <label className="switch">
        <input type="checkbox" disabled={!inApp} checked={edr.enabled} onChange={(e) => edr.setEnabled(e.target.checked)} />
        <span>
          Vigilar este equipo
          <small>
            Observa cambios masivos de archivos, programas sospechosos y lo que se instala para arrancar solo.
            Crea un archivo señuelo oculto en Documentos, Escritorio, Imágenes y Descargas. Funciona mientras Cibra está abierta.
          </small>
        </span>
      </label>
      {edr.error && <p className="error">{edr.error}</p>}
      {note && <p className="note" role="status">{note}</p>}

      <section>
        <h2>Alertas de esta sesión</h2>
        {edr.alerts.length === 0 && <p className="muted">{edr.enabled ? 'Sin novedades.' : 'Activa la vigilancia para recibir alertas.'}</p>}
        {edr.alerts.map((alert) => (
          <article key={alert.id} className={`verdict ${TONE[alert.severity]}`}>
            <h3>{LEVEL[alert.severity]}: {alert.message}</h3>
            <p className="muted">{new Date(alert.occurred_at_ms).toLocaleTimeString('es-CO')}</p>
            {alert.path && <p className="path">{alert.path}</p>}
            {alert.processes.length > 0 && (
              <ul className="rows">
                {alert.processes.map((p) => (
                  <li key={`${p.pid}-${p.started}`}>
                    <span><strong>{p.name}</strong> <span className="path muted">{p.path}</span></span>
                    <Confirm
                      label="Finalizar"
                      question={`¿Cerrar ${p.name}? Se pierde lo que no haya guardado.`}
                      onConfirm={() => void run(() => terminateProcess(p), () => edr.markDone(alert, `${p.name} finalizado`, 'process_killed'))}
                    />
                  </li>
                ))}
              </ul>
            )}
            {(alert.rule === 'RANSOM_ENCRYPT' || alert.rule === 'CANARY') && (
              <p>Los programas de la lista son los que más estaban escribiendo en disco: pueden no ser el responsable. Revísalos antes de cerrarlos y desconecta el equipo de la red si no reconoces la actividad.</p>
            )}
            {alert.path && !alert.done.includes('Archivo en cuarentena') && (
              <Confirm label="Poner en cuarentena" question="El archivo se mueve y deja de poder ejecutarse." onConfirm={() => void quarantine(alert, alert.path!)} />
            )}
            {alert.done.length > 0 && <p><strong>Hecho:</strong> {alert.done.join(', ')}</p>}
          </article>
        ))}
      </section>

      <section>
        <h2>Cuarentena</h2>
        {vault.length === 0 && <p className="muted">No hay archivos en cuarentena.</p>}
        <ul className="rows">
          {vault.map((item) => (
            <li key={item.id}>
              <span className="path">{item.original_path}</span>
              <Confirm label="Restaurar" question="Volverá a su carpeta original." onConfirm={() => void run(() => quarantineRestore(item.id), () => setNote('Archivo restaurado.'))} />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Simulacro de ransomware</h2>
        <p>Crea una carpeta nueva en Documentos con 20 archivos de mentira y los altera. No toca tus archivos. Puedes borrar la carpeta después.</p>
        <button
          className="quiet"
          disabled={!inApp || !edr.enabled}
          onClick={async () => {
            try {
              setNote(`Simulacro creado en ${await simulateAttack()}. La alerta aparece en unos segundos.`);
            } catch (e) {
              setNote(explain(e));
            }
          }}
        >
          Hacer un simulacro
        </button>
      </section>
    </>
  );
}
