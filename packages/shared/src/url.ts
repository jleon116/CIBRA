// Anonimización de URLs (Ley 1581): se aplica ANTES de que una URL salga del equipo.
// El Worker y la carga de la lista de amenazas deben usar estas mismas funciones.

export interface AnonymizedUrl {
  url: string;
  domain: string;
}

const EMAIL = /[^/]+(@|%40)[^/]+/i;
const LONG_NUMBER = /\d{6,}/; // celulares, cédulas, cuentas
const TOKEN = /^(?=.*\d)[A-Za-z0-9_\-=.~]{20,}$/;

export function anonymizeUrl(input: string): AnonymizedUrl | null {
  const raw = input.trim();
  if (!raw || /\s/.test(raw)) return null;

  let parsed: URL;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const domain = parsed.hostname.replace(/\.+$/, '');
  if (!domain.includes('.')) return null;

  // Se descartan usuario, contraseña, parámetros y fragmento.
  const path = parsed.pathname
    .split('/')
    .map((s) => (EMAIL.test(s) || LONG_NUMBER.test(s) || TOKEN.test(s) ? ':id' : s))
    .join('/')
    .replace(/\/+$/, '');

  const port = parsed.port ? `:${parsed.port}` : '';
  return { url: `${parsed.protocol}//${domain}${port}${path}`, domain };
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
