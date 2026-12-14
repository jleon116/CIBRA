// Escudo en tiempo real: revisa lo que se copia al portapapeles (opcional).
import { readText } from '@tauri-apps/plugin-clipboard-manager';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { checkText, type CheckResult } from './shield.ts';

export function watchClipboard(onThreat: (result: CheckResult) => void): () => void {
  let previous: string | null = null; // lo copiado antes de activar no se revisa
  let busy = false;

  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const text = (await readText().catch(() => '')) ?? '';
      const first = previous === null;
      const same = text === previous;
      previous = text;
      if (first || same || !text || text.length > 2000) return;
      const result = await checkText(text, true);
      if (result.links.some((l) => l.verdict === 'suspicious' || l.verdict === 'malicious')) {
        onThreat(result);
        if ((await isPermissionGranted()) || (await requestPermission()) === 'granted') {
          sendNotification({ title: 'Cibra: enlace peligroso', body: 'No abras el enlace que acabas de copiar.' });
        }
      }
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(tick, 1500);
  void tick();
  return () => clearInterval(timer);
}
