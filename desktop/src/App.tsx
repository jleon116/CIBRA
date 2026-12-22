import type { Entitlements } from '@cibra/shared';
import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import logo from '../icon.svg';
import { Abeja, AbejaDefs } from './components/Abeja.tsx';
import { Actualizacion } from './components/Actualizacion.tsx';
import { PASOS, Recorrido } from './components/Recorrido.tsx';
import { FREE, supabase, syncDevice } from './lib/cloud.ts';
import { useEdr } from './lib/edr.ts';
import { inApp } from './lib/native.ts';
import type { CheckResult } from './lib/shield.ts';
import { watchClipboard } from './lib/watcher.ts';
import { Account } from './views/Account.tsx';
import { Group } from './views/Group.tsx';
import { Help } from './views/Help.tsx';
import { Home } from './views/Home.tsx';
import { Incidents } from './views/Incidents.tsx';
import { Learn } from './views/Learn.tsx';
import { Protection } from './views/Protection.tsx';
import { Scan } from './views/Scan.tsx';

const VIEWS = { home: 'Inicio', scan: 'Escanear', protection: 'Protección', incidents: 'Incidentes', learn: 'Aprender', group: 'Mi grupo', account: 'Cuenta', help: 'Ayuda' };
type View = keyof typeof VIEWS;
const PLAN_NAMES = { free: 'CIBRA Free', plus: 'CIBRA Plus', total: 'CIBRA Total' };

export function App() {
  const [view, setView] = useState<View>('home');
  const [session, setSession] = useState<Session | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlements>(FREE);
  const [shield, setShield] = useState(() => localStorage.getItem('cibra.shield') === 'on');
  const [threat, setThreat] = useState<CheckResult | null>(null);
  // El recorrido se muestra solo la primera vez; luego se repite desde Ayuda.
  const [tour, setTour] = useState<number | null>(() => (localStorage.getItem('cibra.recorrido') ? null : 0));
  const userId = session?.user.id ?? null;
  const edr = useEdr();
  const urgent = edr.alerts.filter((a) => (a.severity === 'critical' || a.severity === 'high') && !a.done.length).length;

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    if (!supabase || !userId) return setEntitlements(FREE);
    const { data } = await supabase.rpc('get_my_entitlements');
    if (data) setEntitlements(data as Entitlements);
  }, [userId]);

  useEffect(() => {
    void refresh();
    void syncDevice();
  }, [refresh]);

  useEffect(() => {
    localStorage.setItem('cibra.shield', shield ? 'on' : 'off');
    if (!shield || !inApp) return;
    return watchClipboard((result) => {
      setThreat(result);
      setView('home');
    });
  }, [shield]);

  const account = () => setView('account');
  const goTour = useCallback((n: number) => {
    setTour(n);
    setView(PASOS[n].view);
  }, []);
  const endTour = useCallback(() => {
    setTour(null);
    localStorage.setItem('cibra.recorrido', 'visto');
  }, []);

  return (
    <div className="shell">
      <AbejaDefs />
      <nav>
        <p className="brand"><img src={logo} alt="" width="30" height="30" /> Cibra</p>
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button key={key} aria-current={view === key ? 'page' : undefined} className={tour !== null && PASOS[tour].view === key ? 'resaltado' : undefined} onClick={() => setView(key)}>
            {VIEWS[key]}{key === 'protection' && urgent > 0 && <span className="badge">{urgent}</span>}
          </button>
        ))}
        <div className="bottom">
          <Abeja animo={urgent > 0 ? 'alerta' : 'tranquila'} size={96} className="mini" />
          {entitlements.shows_ads && (
            <aside className="ad">
              <p>Publicidad</p>
              <strong>¿Tienes un negocio?</strong>
              <span>CIBRA Total cuida los equipos de tu gente desde una sola cuenta.</span>
            </aside>
          )}
          <p>{PLAN_NAMES[entitlements.plan]}</p>
        </div>
      </nav>
      <main>
        <Actualizacion />
        {/* El escáner queda montado para no perder el progreso al cambiar de vista. */}
        <div hidden={view !== 'scan'}><Scan /></div>
        {view === 'home' && (
          <Home entitlements={entitlements} shield={shield} onShield={setShield} threat={threat} onScan={() => setView('scan')} />
        )}
        {view === 'protection' && <Protection edr={edr} />}
        {view === 'incidents' && <Incidents userId={userId} onAccount={account} />}
        {view === 'learn' && <Learn signedIn={Boolean(userId)} onReward={refresh} onAccount={account} />}
        {view === 'group' && <Group userId={userId} entitlements={entitlements} onChange={refresh} onAccount={account} />}
        {view === 'help' && <Help onTour={() => goTour(0)} onGo={setView} />}
        {view === 'account' && (
          <Account email={session?.user.email ?? null} userId={userId} entitlements={entitlements} onChange={refresh} />
        )}
      </main>
      {tour !== null && <Recorrido paso={tour} onPaso={goTour} onCerrar={endTour} />}
    </div>
  );
}
