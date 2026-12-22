// Páginas de la web de Cibra que la app abre en el navegador.
import { openUrl } from '@tauri-apps/plugin-opener';
import { inApp } from './native.ts';

const WEB = 'https://cibra.cibra-worker.workers.dev';
export const PRIVACY_URL = `${WEB}/privacidad/`;
export const REPORT_URL = `${WEB}/reportar/`;

export const openExternal = (url: string) => void (inApp ? openUrl(url) : window.open(url, '_blank', 'noopener'));
