import { formatCOP, type Entitlements } from '@cibra/shared';
import { openUrl } from '@tauri-apps/plugin-opener';
import { useEffect, useState } from 'react';
import { explain, supabase } from '../lib/cloud.ts';
import { inApp, saveExport } from '../lib/native.ts';

const POLICY_VERSION = '1.0';
const POLICY_URL = 'https://github.com/jleon116/CIBRA/blob/main/docs/PRIVACIDAD.md';

interface Plan {
  code: string;
  name: string;
  price_cop_monthly: number;
}

const BENEFITS: Record<string, string> = {
  free: 'Escaneo de archivos y enlaces y retos educativos. Con publicidad.',
  plus: 'Sin publicidad, alertas ampliadas y verificaciones prioritarias.',
  total: 'Todo lo de Plus y protección compartida para 5 personas.',
};

const openPolicy = () => void (inApp ? openUrl(POLICY_URL) : window.open(POLICY_URL));

function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const auth = supabase!.auth;
    const { data, error } = mode === 'up'
      ? await auth.signUp({ email, password, options: { data: { display_name: name } } })
      : await auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setMessage(explain(error));
    if (!data.session) return setMessage('Te enviamos un correo. Confírmalo y luego entra.');
    if (mode === 'up') await supabase!.from('consents').insert({ policy_version: POLICY_VERSION });
  }

  return (
    <>
      <h1>{mode === 'up' ? 'Crea tu cuenta' : 'Entra a tu cuenta'}</h1>
      <p>El escáner y el verificador funcionan sin cuenta. La cuenta activa planes, retos y grupos.</p>
      <form className="stack" onSubmit={submit}>
        {mode === 'up' && (
          <>
            <label htmlFor="name">Tu nombre</label>
            <input id="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </>
        )}
        <label htmlFor="email">Correo</label>
        <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">Contraseña (mínimo 8 caracteres)</label>
        <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        {mode === 'up' && (
          <>
            <label className="switch">
              <input type="checkbox" required checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              <span>Autorizo el tratamiento de mis datos según la política de privacidad (Ley 1581).</span>
            </label>
            <button type="button" className="link" onClick={openPolicy}>Leer la política</button>
          </>
        )}
        <button disabled={busy}>{mode === 'up' ? 'Crear cuenta' : 'Entrar'}</button>
      </form>
      {message && <p className="error">{message}</p>}
      <p><button className="link" onClick={() => setMode(mode === 'up' ? 'in' : 'up')}>
        {mode === 'up' ? 'Ya tengo cuenta' : 'Quiero crear una cuenta'}
      </button></p>
    </>
  );
}

export function Account({ email, userId, entitlements, onChange }: {
  email: string | null;
  userId: string | null;
  entitlements: Entitlements;
  onChange: () => void;
}) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [request, setRequest] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    void supabase?.from('plans').select('code,name,price_cop_monthly').order('rank').then(({ data }) => setPlans(data ?? []));
  }, []);

  useEffect(() => {
    if (!userId) return setName('');
    void supabase?.from('profiles').select('display_name').eq('id', userId).single().then(({ data }) => setName(data?.display_name ?? ''));
  }, [userId]);

  if (!supabase) {
    return (
      <>
        <h1>Cuenta</h1>
        <p>Esta instalación funciona en modo local: no tiene un servidor configurado. El escáner y el verificador de enlaces siguen activos.</p>
      </>
    );
  }
  if (!userId) return <SignIn />;
  const db = supabase;

  async function redeem(event: React.FormEvent) {
    event.preventDefault();
    const { data, error } = await db.rpc('redeem_activation_code', { p_code: code });
    if (error || !data.ok) return setMessage(explain(error ?? data.error));
    setCode('');
    setMessage('Plan activado.');
    onChange();
  }

  async function report(result: PromiseLike<{ error: unknown }>, success: string) {
    const { error } = await result;
    setMessage(error ? explain(error) : success);
  }

  async function exportData() {
    const { data, error } = await db.rpc('export_my_data');
    if (error) return setMessage(explain(error));
    try {
      if (await saveExport(JSON.stringify(data, null, 2))) setMessage('Datos guardados.');
    } catch (e) {
      setMessage(explain(e));
    }
  }

  async function deleteAccount() {
    const { error } = await db.rpc('delete_my_account', { p_confirmation: confirmation });
    if (error) return setMessage(explain(error));
    localStorage.removeItem(`cibra.device.${userId}`);
    localStorage.removeItem('cibra.lastScan');
    await db.auth.signOut({ scope: 'local' });
  }

  return (
    <>
      <h1>Tu cuenta</h1>
      <p>{email} <button className="link" onClick={() => void db.auth.signOut()}>Cerrar sesión</button></p>
      {message && <p className="note" role="status">{message}</p>}

      <section>
        <h2>Planes</h2>
        <ul className="plans">
          {plans.map((p) => (
            <li key={p.code} className={p.code === entitlements.plan ? 'current' : ''}>
              <h3>{p.name}</h3>
              <p className="price">{formatCOP(p.price_cop_monthly)}<small> al mes</small></p>
              <p>{BENEFITS[p.code]}</p>
              {p.code === entitlements.plan && <p className="muted">Tu plan{entitlements.via_group ? ', por tu grupo' : ''}</p>}
            </li>
          ))}
        </ul>
        <form className="stack" onSubmit={redeem}>
          <label htmlFor="code">Código de activación</label>
          <input id="code" required value={code} onChange={(e) => setCode(e.target.value)} />
          <button>Activar</button>
        </form>
      </section>

      <section>
        <h2>Mis datos (Ley 1581)</h2>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void report(db.from('profiles').update({ display_name: name }).eq('id', userId), 'Nombre actualizado.'); }}>
          <label htmlFor="display-name">Corregir mi nombre</label>
          <input id="display-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="quiet">Guardar nombre</button>
        </form>
        <p><button className="quiet" onClick={exportData}>Exportar mis datos</button></p>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void report(db.from('data_requests').insert({ request_type: 'opposition', detail: request }), 'Solicitud registrada.'); setRequest(''); }}>
          <label htmlFor="request">Oponerme a un tratamiento o revocar mi autorización</label>
          <textarea id="request" rows={2} required maxLength={1000} value={request} onChange={(e) => setRequest(e.target.value)} />
          <button className="quiet">Enviar solicitud</button>
        </form>
        <p><button className="link" onClick={openPolicy}>Leer la política de privacidad</button></p>
      </section>

      <section>
        <h2>Eliminar mi cuenta</h2>
        <p>Borra tu cuenta y todos sus registros. No se puede deshacer.</p>
        <div className="stack">
          <label htmlFor="confirm">Escribe ELIMINAR para confirmar</label>
          <input id="confirm" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          <button className="danger" disabled={confirmation !== 'ELIMINAR'} onClick={deleteAccount}>Eliminar mi cuenta</button>
        </div>
      </section>
    </>
  );
}
