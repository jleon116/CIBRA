import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { useEffect, useState } from 'react';
import { inApp } from '../lib/native.ts';

type Estado = { fase: 'lista' } | { fase: 'bajando'; porcentaje: number | null } | { fase: 'error' };

/**
 * Busca una versión nueva al abrir la app. Tauri verifica la firma del paquete con la llave pública
 * de tauri.conf.json: un archivo sin esa firma no se instala.
 */
export function Actualizacion() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [estado, setEstado] = useState<Estado>({ fase: 'lista' });
  const [oculta, setOculta] = useState(false);

  useEffect(() => {
    if (!inApp) return;
    // Espera unos segundos para no competir con el arranque.
    const timer = setTimeout(() => {
      check().then(setUpdate).catch(() => {}); // sin internet se intenta en el próximo arranque
    }, 5000);
    return () => clearTimeout(timer);
  }, []);

  if (!update || oculta) return null;

  const instalar = async () => {
    let total = 0;
    let recibido = 0;
    setEstado({ fase: 'bajando', porcentaje: null });
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0;
        if (event.event === 'Progress') {
          recibido += event.data.chunkLength;
          setEstado({ fase: 'bajando', porcentaje: total ? Math.round((recibido / total) * 100) : null });
        }
      });
      await relaunch(); // en Windows el instalador ya cierra y vuelve a abrir la app
    } catch {
      setEstado({ fase: 'error' });
    }
  };

  const bajando = estado.fase === 'bajando';
  return (
    <section className="actualizacion" role="status" aria-live="polite">
      <div className="stack">
        <h2>Hay una versión nueva de Cibra: {update.version}</h2>
        {update.body && <p className="novedades">{update.body}</p>}
        {bajando && (
          <p>
            Descargando{estado.porcentaje !== null && ` (${estado.porcentaje} %)`}. Cibra se cerrará y volverá a
            abrir sola.
          </p>
        )}
        {estado.fase === 'error' && (
          <p>No se pudo instalar. Revisa tu conexión e inténtalo de nuevo, o descárgala desde la página de Cibra.</p>
        )}
      </div>
      <p className="acciones">
        <button onClick={() => void instalar()} disabled={bajando}>
          {bajando ? 'Actualizando…' : 'Actualizar ahora'}
        </button>
        {!bajando && <button className="quiet" onClick={() => setOculta(true)}>Más tarde</button>}
      </p>
    </section>
  );
}
