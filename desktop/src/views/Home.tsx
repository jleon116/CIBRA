import type { Entitlements } from '@cibra/shared';
import { useEffect, useState } from 'react';
import { LinkChecker, Verdicts } from '../components/LinkChecker.tsx';
import { Abeja, animoDe } from '../components/Abeja.tsx';
import { lastScan, protectionStatus, supabase } from '../lib/cloud.ts';
import { inApp } from '../lib/native.ts';
import type { CheckResult } from '../lib/shield.ts';

const HEADLINES = {
  unknown: 'Todavía no has revisado este equipo',
  protected: 'Sin amenazas en el último escaneo',
  attention: 'Hay archivos que conviene revisar',
  at_risk: 'Encontramos una amenaza',
};

interface Alert {
  id: number;
  title: string;
  body: string;
}

interface Props {
  entitlements: Entitlements;
  shield: boolean;
  onShield: (on: boolean) => void;
  threat: CheckResult | null;
  onScan: () => void;
}

export function Home({ entitlements, shield, onShield, threat, onScan }: Props) {
  const scan = lastScan();
  const status = protectionStatus(scan);
  const [alerts, setAlerts] = useState<Alert[]>([]);

  useEffect(() => {
    if (!supabase || !entitlements.extended_alerts) return setAlerts([]);
    void supabase.from('alerts').select('id,title,body').is('read_at', null)
      .order('created_at', { ascending: false }).limit(5)
      .then(({ data }) => setAlerts(data ?? []));
  }, [entitlements.extended_alerts]);

  async function dismiss(id: number) {
    await supabase?.from('alerts').update({ read_at: new Date().toISOString() }).eq('id', id);
    setAlerts((list) => list.filter((a) => a.id !== id));
  }

  return (
    <>
      <header className="hero">
        <Abeja animo={animoDe(status)} size={200} />
        <div className="stack">
          <h1>{HEADLINES[status]}</h1>
          {scan && <p>{scan.files} archivos revisados el {new Date(scan.at).toLocaleString('es-CO')}.</p>}
          <button onClick={onScan}>Escanear ahora</button>
          <label className="switch">
            <input type="checkbox" checked={shield} disabled={!inApp} onChange={(e) => onShield(e.target.checked)} />
            <span>
              Escudo de enlaces
              <small>Revisa los enlaces que copies mientras Cibra esté abierto.</small>
            </span>
          </label>
        </div>
      </header>

      {threat && (
        <section>
          <h2>El escudo detectó un enlace peligroso que copiaste</h2>
          <Verdicts result={threat} />
        </section>
      )}

      {alerts.length > 0 && (
        <section>
          <h2>Alertas</h2>
          <ul className="rows">
            {alerts.map((a) => (
              <li key={a.id}>
                <span><strong>{a.title}</strong> {a.body}</span>
                <button className="quiet" onClick={() => dismiss(a.id)}>Marcar como leída</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <LinkChecker />
    </>
  );
}
