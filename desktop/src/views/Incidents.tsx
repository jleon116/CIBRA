import type { Incident, IncidentsResponse, RuleCode } from '@cibra/shared';
import { useCallback, useEffect, useState } from 'react';
import { apiGet, explain, setIncidentStatus } from '../lib/cloud.ts';
import { flush, loadConsent, saveConsent, type Consent } from '../lib/telemetry.ts';

const INCIDENT: Record<string, [title: string, advice: string]> = {
  RANSOMWARE_ACTIVITY: ['Posible ransomware', 'Desconecta el equipo de la red y revisa tus copias de seguridad.'],
  CANARY_MODIFIED: ['Alteraron un archivo señuelo', 'Revisa qué programas están abiertos y desconecta la red si no los reconoces.'],
  SUSPICIOUS_PROCESS: ['Programa sospechoso', 'Ciérralo y analiza el archivo antes de volver a abrirlo.'],
  PERSISTENCE_ADDED: ['Algo quiere arrancar con tu equipo', 'Si no lo instalaste tú, ponlo en cuarentena.'],
  MALICIOUS_FILE: ['Archivo peligroso', 'No lo abras. Ponlo en cuarentena.'],
  DANGEROUS_LINK: ['Enlace peligroso', 'No entres ni escribas tus claves. Tu banco no las pide por mensaje.'],
  LINK_THEN_EXECUTION: ['Enlace peligroso y luego un programa', 'Puede que el enlace haya descargado algo. Revisa las descargas recientes.'],
  RANSOMWARE_CHAIN: ['Ataque de ransomware en curso', 'Apaga la red, no pagues y pide ayuda antes de reiniciar.'],
  CAMPAIGN: ['La misma amenaza en varias personas del grupo', 'Avisa a todos para que no abran ese archivo o enlace.'],
  GROUP_RANSOMWARE: ['Cifrado en varios equipos del grupo', 'Desconecten los equipos de la red compartida ahora.'],
};

const RULE: Record<RuleCode, string> = {
  RANSOM_ENCRYPT: 'Archivos cifrados en ráfaga', CANARY: 'Señuelo alterado', MASS_CHANGE: 'Cambios masivos',
  SYSTEM_IMPERSONATION: 'Programa que imita a Windows', DOUBLE_EXTENSION_PROCESS: 'Programa disfrazado',
  RTLO_PROCESS: 'Nombre engañoso', TEMP_EXECUTABLE: 'Programa desde temporales',
  PERSISTENCE_RISKY: 'Arranque automático peligroso', PERSISTENCE_NEW: 'Nuevo arranque automático',
  FILE_MALICIOUS: 'Archivo malicioso', FILE_SUSPICIOUS: 'Archivo sospechoso',
  LINK_MALICIOUS: 'Enlace malicioso', LINK_SUSPICIOUS: 'Enlace sospechoso',
};

const STATUS = { open: 'Abierto', acknowledged: 'En revisión', resolved: 'Resuelto' };
const ACTION = { none: '', process_killed: 'proceso finalizado', file_quarantined: 'en cuarentena' };

export function Incidents({ userId, onAccount }: { userId: string | null; onAccount: () => void }) {
  const [consent, setConsent] = useState<Consent | null>(null);
  const [data, setData] = useState<IncidentsResponse | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    await flush();
    const next = await apiGet<IncidentsResponse>('/v1/incidents');
    if (next) setData(next);
    setError(next ? '' : 'No pudimos consultar la nube. Se reintenta en unos segundos.');
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void loadConsent().then(setConsent);
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [userId, load]);

  if (!userId) {
    return (
      <>
        <h1>Incidentes</h1>
        <p>Las alertas de este equipo aparecen en Protección. Para ver tu línea de tiempo, <button className="link" onClick={onAccount}>entra a tu cuenta</button>.</p>
      </>
    );
  }

  async function change(next: Consent) {
    try {
      await saveConsent(next);
      setConsent(await loadConsent());
      await load();
    } catch (e) {
      setError(explain(e));
    }
  }

  async function mark(incident: Incident, status: Incident['status']) {
    if (await setIncidentStatus(incident.id, status)) await load();
    else setError('No se pudo cambiar el estado.');
  }

  return (
    <>
      <h1>{data?.level === 'xdr' ? 'Consola del grupo' : 'Incidentes'}</h1>

      {consent && (
        <div className="stack">
          <label className="switch">
            <input type="checkbox" checked={consent.cloud} onChange={(e) => void change({ ...consent, cloud: e.target.checked })} />
            <span>
              Guardar mis alertas de seguridad en la nube
              <small>Se envían el tipo de alerta, la hora, huellas (hash), dominios y el tipo de carpeta. Nunca archivos, rutas ni nombres de archivo. Quedan asociadas a tu cuenta y se borran a los 90 días.</small>
            </span>
          </label>
          <label className="switch">
            <input type="checkbox" disabled={!consent.cloud} checked={consent.share_group} onChange={(e) => void change({ ...consent, share_group: e.target.checked })} />
            <span>
              Compartirlas con mi grupo
              <small>Permite que quien administra tu grupo vea los incidentes en los que coincides con otras personas, con tu nombre y el de tu equipo. Puedes retirarlo cuando quieras.</small>
            </span>
          </label>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {data?.level === 'basic' && <p className="note">Con CIBRA Free ves avisos y consejos. Plus muestra la línea de tiempo de cada alerta y Total correlaciona las señales de tu grupo.</p>}

      <section>
        <h2>Línea de tiempo</h2>
        {data && data.incidents.length === 0 && <p className="muted">No hay incidentes.</p>}
        {data?.incidents.map((i) => {
          const [title, advice] = INCIDENT[i.rule_code] ?? [i.rule_code, ''];
          return (
            <article key={i.id} className={`verdict ${i.severity === 'medium' ? 'suspicious' : 'malicious'}`}>
              <h3>{title}</h3>
              <p className="muted">
                {STATUS[i.status]}. {i.scope === 'group' && 'Afecta a tu grupo. '}{new Date(i.last_seen).toLocaleString('es-CO')}
              </p>
              <p>{advice}</p>
              {i.events.length > 0 && (
                <ol className="timeline">
                  {i.events.map((e, index) => (
                    <li key={index}>
                      <time>{new Date(e.occurred_at).toLocaleTimeString('es-CO')}</time>
                      <span>
                        {RULE[e.rule] ?? e.rule}
                        {e.domain && <span className="path">{e.domain}</span>}
                        <small className="muted">
                          {[e.member_name, e.device_name, ACTION[e.action]].filter(Boolean).join(', ')}
                        </small>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {i.status !== 'resolved' && (
                <div className="buttons">
                  {i.status === 'open' && <button className="quiet" onClick={() => void mark(i, 'acknowledged')}>Marcar en revisión</button>}
                  <button className="quiet" onClick={() => void mark(i, 'resolved')}>Marcar resuelto</button>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}
