import { getVersion } from '@tauri-apps/api/app';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { sendSupport, type SupportReport } from '../lib/cloud.ts';
import { openExternal, PRIVACY_URL } from '../lib/links.ts';
import { deviceInfo, inApp } from '../lib/native.ts';

type Ir = (view: 'scan' | 'protection' | 'account' | 'group') => void;

const PREGUNTAS: { tema: string; items: { q: string; a: (ir: Ir) => ReactNode }[] }[] = [
  {
    tema: 'Alertas y archivos',
    items: [
      { q: 'Cibra marcó como sospechoso un archivo que es mío', a: (ir) => <>Si lo pusiste en cuarentena, no se borró: en <button className="link" onClick={() => ir('protection')}>Protección</button>, busca <strong>Cuarentena</strong> y pulsa <strong>Restaurar</strong>. Vuelve a su carpeta original. Restáuralo solo si sabes de dónde viene. Si crees que Cibra se equivocó, repórtalo abajo como falso positivo.</> },
      { q: 'El escudo de enlaces no me avisó', a: () => <>El escudo y la vigilancia del equipo funcionan mientras la app está abierta. Revisa en <strong>Inicio</strong> que <strong>Escudo de enlaces</strong> esté activado. También puedes pegar el mensaje en <strong>¿Te llegó un enlace raro?</strong> para revisarlo.</> },
      { q: 'Ya toqué un enlace falso, ¿qué hago?', a: (ir) => <>No escribas más datos. Llama a tu banco por el número oficial de la app o de tu tarjeta, cambia tu clave desde la app oficial y <button className="link" onClick={() => ir('scan')}>escanea tu carpeta de Descargas</button>.</> },
      { q: '¿Tengo que desactivar Windows Defender?', a: () => <>No. Cibra trabaja junto a Windows Defender y le suma protección contra estafas. Déjalo activado.</> },
    ],
  },
  {
    tema: 'Actualizaciones, cuenta y grupo',
    items: [
      { q: '¿Cómo actualizo Cibra?', a: () => <>Solo. Cuando sale una versión nueva, la app muestra un aviso arriba al abrirse; pulsa <strong>Actualizar ahora</strong> y Cibra se instala y vuelve a abrir. Las actualizaciones van firmadas.</> },
      { q: '¿Cómo activo mi plan con un código?', a: (ir) => <>Entra a <button className="link" onClick={() => ir('account')}>Cuenta</button>, escribe el código en <strong>Código de activación</strong> y pulsa <strong>Activar</strong>. Durante la versión de prueba no hay cobros.</> },
      { q: '¿Cómo invito a mi grupo en CIBRA Total?', a: (ir) => <>En <button className="link" onClick={() => ir('group')}>Mi grupo</button>, pulsa <strong>Crear código</strong> y compártelo. La otra persona lo escribe en <strong>¿Te invitaron?</strong> y pulsa <strong>Unirme</strong>. Cada quien puede salir del grupo cuando quiera.</> },
    ],
  },
  {
    tema: 'Privacidad y desinstalación',
    items: [
      { q: '¿Qué datos salen de mi equipo?', a: () => <>Nunca se suben archivos, nombres ni rutas de archivos. A internet solo viajan huellas (hash) de programas y hallazgos, y enlaces ya anonimizados. <button className="link" onClick={() => openExternal(PRIVACY_URL)}>Leer la política de privacidad</button></> },
      { q: '¿Cómo descargo o borro mis datos?', a: (ir) => <>En <button className="link" onClick={() => ir('account')}>Cuenta</button>, sección <strong>Mis datos (Ley 1581)</strong>, pulsa <strong>Exportar mis datos</strong>. Para borrarlo todo, usa <strong>Eliminar mi cuenta</strong>.</> },
      { q: '¿Cómo desinstalo Cibra?', a: () => <>En Windows: <strong>Configuración</strong>, <strong>Aplicaciones</strong>, <strong>Aplicaciones instaladas</strong>, busca Cibra y pulsa <strong>Desinstalar</strong>. En Mac: arrastra Cibra desde Aplicaciones a la Papelera.</> },
    ],
  },
];

const GUIA: { title: string; body: string; view?: Parameters<Ir>[0]; accion?: string }[] = [
  { title: 'Escanea tu carpeta de Descargas', body: 'Es donde llegan los archivos de correos y WhatsApp.', view: 'scan', accion: 'Ir a Escanear' },
  { title: 'Activa el Escudo de enlaces', body: 'En Inicio. Revisa los enlaces que copias mientras Cibra está abierta.' },
  { title: 'Activa la vigilancia del equipo', body: 'En Protección, "Vigilar este equipo". Te avisa si algo empieza a cifrar tus archivos.', view: 'protection', accion: 'Ir a Protección' },
  { title: 'Haz el simulacro de ransomware', body: 'Ves cómo se ve una alerta real sin tocar tus archivos.', view: 'protection', accion: 'Hacer el simulacro' },
  { title: 'Crea tu cuenta', body: 'Guardas tu progreso, ves tus incidentes y puedes activar un plan.', view: 'account', accion: 'Ir a Cuenta' },
];

const MENSAJES = {
  ok: '¡Gracias! Recibimos tu reporte.',
  okCorreo: '¡Gracias! Recibimos tu reporte y te responderemos a tu correo.',
  limit: 'Enviaste varios reportes seguidos. Intenta de nuevo en un minuto.',
  error: 'No pudimos enviarlo en este momento. Intenta de nuevo en unos minutos.',
  offline: 'No hay conexión con el servidor de Cibra. Revisa tu internet e intenta de nuevo.',
};

function Reportar() {
  const [tipo, setTipo] = useState<SupportReport['tipo']>('fallo');
  const [mensaje, setMensaje] = useState('');
  const [correo, setCorreo] = useState('');
  const [acepto, setAcepto] = useState(false);
  const [estado, setEstado] = useState<{ texto: string; error: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [equipo, setEquipo] = useState({ version: '', sistema: '' });

  useEffect(() => {
    if (!inApp) return;
    void Promise.all([getVersion(), deviceInfo()]).then(([version, info]) => setEquipo({ version, sistema: info.platform }), () => {});
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (mensaje.trim().length < 10) return setEstado({ texto: 'Describe el problema con al menos 10 caracteres.', error: true });
    if (correo.trim() && !acepto) return setEstado({ texto: 'Para responderte por correo necesitamos tu autorización.', error: true });
    setEnviando(true);
    setEstado({ texto: 'Enviando…', error: false });
    const r = await sendSupport({ tipo, mensaje, correo: correo.trim(), acepto, ...equipo });
    setEnviando(false);
    if (r !== 'ok') return setEstado({ texto: MENSAJES[r], error: true });
    setEstado({ texto: correo.trim() ? MENSAJES.okCorreo : MENSAJES.ok, error: false });
    setMensaje('');
    setCorreo('');
    setAcepto(false);
  }

  return (
    <form className="stack reportar" onSubmit={enviar} noValidate>
      <label htmlFor="r-tipo">¿Qué pasó?</label>
      <select id="r-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as SupportReport['tipo'])}>
        <option value="fallo">Un fallo de la app</option>
        <option value="falso_positivo">Un falso positivo</option>
        <option value="pregunta">Tengo una pregunta</option>
        <option value="otro">Otro</option>
      </select>
      <label htmlFor="r-mensaje">Describe el problema</label>
      <textarea id="r-mensaje" rows={4} maxLength={3000} required value={mensaje} placeholder="Qué estabas haciendo, qué esperabas y qué pasó." onChange={(e) => setMensaje(e.target.value)} />
      <label htmlFor="r-correo">Tu correo, si quieres respuesta (opcional)</label>
      <input id="r-correo" type="email" maxLength={254} autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} />
      {correo.trim() && (
        <label className="switch">
          <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
          <span>Autorizo a Cibra a usar mi correo solo para responder este reporte, según la <button type="button" className="link" onClick={() => openExternal(PRIVACY_URL)}>política de privacidad</button>.</span>
        </label>
      )}
      {equipo.version && <p className="muted">Se envía también tu versión de Cibra ({equipo.version}) y tu sistema ({equipo.sistema}). No incluyas claves ni datos personales.</p>}
      <button disabled={enviando}>Enviar reporte</button>
      {estado && <p className={estado.error ? 'error' : 'note'} role="status">{estado.texto}</p>}
    </form>
  );
}

export function Help({ onTour, onGo }: { onTour: () => void; onGo: Ir }) {
  return (
    <>
      <h1>Ayuda</h1>
      <p>Aprende a usar Cibra, resuelve dudas y cuéntanos si algo falla.</p>

      <section className="tarjeta-recorrido">
        <div>
          <h2>Recorrido por la app</h2>
          <p>Un minuto, paso a paso, por cada parte de Cibra.</p>
        </div>
        <button onClick={onTour}>Empezar el recorrido</button>
      </section>

      <section>
        <h2>Guía rápida: deja Cibra lista</h2>
        <ol className="guia">
          {GUIA.map((g) => (
            <li key={g.title}>
              <span><strong>{g.title}</strong> {g.body}</span>
              {g.view && <button className="quiet" onClick={() => onGo(g.view!)}>{g.accion}</button>}
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>Preguntas frecuentes</h2>
        {PREGUNTAS.map((t) => (
          <div key={t.tema} className="tema">
            <h3>{t.tema}</h3>
            {t.items.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a(onGo)}</p>
              </details>
            ))}
          </div>
        ))}
      </section>

      <section id="reportar">
        <h2>Reportar un problema</h2>
        <p>Cuéntanos qué pasó. El reporte le llega al equipo de Cibra por correo.</p>
        <Reportar />
      </section>

      <section>
        <h2>Tus datos (Ley 1581)</h2>
        <p>Exporta, corrige o elimina tus datos en <button className="link" onClick={() => onGo('account')}>Cuenta</button>, sección <strong>Mis datos</strong>. Ahí también puedes oponerte a un tratamiento o revocar tu autorización.</p>
        <p><button className="link" onClick={() => openExternal(PRIVACY_URL)}>Leer la política de privacidad</button></p>
      </section>
    </>
  );
}
