import type { Entitlements } from '@cibra/shared';
import { useCallback, useEffect, useState } from 'react';
import { explain, supabase, syncDevice } from '../lib/cloud.ts';

interface Row {
  group_id: string;
  user_id: string;
  display_name: string;
  role: 'owner' | 'member';
  device_id: string | null;
  device_name: string | null;
  protection_status: string | null;
}

interface MyGroup {
  id: string;
  name: string;
  owner_id: string;
}

const STATE: Record<string, string> = {
  protected: 'Protegido', attention: 'Por revisar', at_risk: 'En riesgo', unknown: 'Sin escanear',
};

export function Group({ userId, entitlements, onChange, onAccount }: {
  userId: string | null;
  entitlements: Entitlements;
  onChange: () => void;
  onAccount: () => void;
}) {
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [invite, setInvite] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('family');
  const [error, setError] = useState('');

  const mine = groups.find((g) => g.owner_id === userId);

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    await syncDevice();
    const { data, error } = await supabase.from('groups').select('id,name,owner_id');
    if (error) return setError(explain(error));
    setGroups(data);
    if (data.some((g) => g.owner_id === userId) && entitlements.shared_protection) {
      const status = await supabase.rpc('get_group_status');
      if (status.error) return setError(explain(status.error));
      setRows(status.data as Row[]);
    } else {
      setRows([]);
    }
  }, [userId, entitlements.shared_protection]);

  useEffect(() => void load(), [load]);

  if (!supabase || !userId) {
    return (
      <>
        <h1>Protección compartida</h1>
        <p>Cuida los equipos de tu familia o de tu negocio. <button className="link" onClick={onAccount}>Entra a tu cuenta</button> para empezar.</p>
      </>
    );
  }
  const db = supabase;

  async function run(action: PromiseLike<{ data: any; error: unknown }>, done?: (data: any) => void) {
    setError('');
    const { data, error } = await action;
    if (error) return setError(explain(error));
    if (data?.ok === false) return setError(explain(data.error));
    done?.(data);
    onChange();
    await load();
  }

  const remove = (groupId: string, member: string) =>
    run(db.from('group_members').delete().eq('group_id', groupId).eq('user_id', member));

  return (
    <>
      <h1>{mine ? mine.name : 'Protección compartida'}</h1>
      {error && <p className="error">{error}</p>}
      {!mine && !entitlements.shared_protection && <p>Para crear un grupo necesitas CIBRA Total. Unirte a uno es gratis.</p>}

      {!mine && entitlements.shared_protection && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(db.rpc('create_group', { p_name: name, p_kind: kind })); }}>
          <label htmlFor="group-name">Nombre del grupo</label>
          <input id="group-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <label htmlFor="group-kind">Tipo</label>
          <select id="group-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="family">Familia</option>
            <option value="business">Pequeño negocio</option>
          </select>
          <button>Crear grupo</button>
        </form>
      )}

      {mine && !entitlements.shared_protection && <p>Tu plan Total no está activo, así que no puedes ver el estado del grupo.</p>}

      {mine && entitlements.shared_protection && (
        <>
          <ul className="rows">
            {rows.map((r) => (
              <li key={`${r.user_id}-${r.device_id}`}>
                <span><strong>{r.display_name || 'Sin nombre'}</strong> {r.device_name ?? 'Aún no ha registrado un equipo'}</span>
                <span className={`state ${r.protection_status ?? 'unknown'}`}>{STATE[r.protection_status ?? 'unknown']}</span>
                {r.role === 'member' && <button className="quiet" onClick={() => remove(r.group_id, r.user_id)}>Quitar</button>}
              </li>
            ))}
          </ul>
          <section>
            <h2>Invitar a alguien</h2>
            <p>Crea un código y envíaselo. Sirve una vez y vence en 48 horas.</p>
            <div className="buttons">
              <button onClick={() => run(db.rpc('create_group_invitation'), (d) => setInvite(d.code))}>Crear código</button>
              <button className="quiet" onClick={() => void load()}>Actualizar estado</button>
              {invite && <code className="code">{invite}</code>}
            </div>
          </section>
        </>
      )}

      {groups.filter((g) => g.owner_id !== userId).map((g) => (
        <section key={g.id}>
          <h2>Haces parte de {g.name}</h2>
          <p>Quien administra el grupo ve el estado de tus equipos. Tus incidentes solo si lo autorizas en Incidentes.</p>
          <button className="quiet" onClick={() => remove(g.id, userId)}>Salir del grupo</button>
        </section>
      ))}

      <section>
        <h2>¿Te invitaron?</h2>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(db.rpc('accept_group_invitation', { p_code: code }), () => setCode('')); }}>
          <label htmlFor="invite-code">Código de invitación</label>
          <input id="invite-code" required value={code} onChange={(e) => setCode(e.target.value)} />
          <p className="muted">Al unirte autorizas que el titular vea tu nombre, tus equipos y su estado de protección.</p>
          <button>Unirme</button>
        </form>
      </section>
    </>
  );
}
