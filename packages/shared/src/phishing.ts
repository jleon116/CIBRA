// Reglas heurísticas contra la suplantación de entidades colombianas.
// Se ejecutan en el equipo (sin internet) y en el Worker.
import type { Verdict } from './api.ts';

/** Debe coincidir con public.official_domains (hay una prueba que lo comprueba). */
export const OFFICIAL_DOMAINS: Record<string, string> = {
  'nequi.com.co': 'Nequi',
  'daviplata.com': 'Daviplata',
  'davivienda.com': 'Daviplata',
  'bancolombia.com': 'Bancolombia',
  'bancol.co': 'Bancolombia',
};

const BRANDS = ['nequi', 'daviplata', 'davivienda', 'bancolombia'];
const BAIT = /(premio|bono|gana|regalo|subsidio|bloque|verific|actualiz|segur|clave|ingres|activa|desbloque|soporte|recarga|devolucion)/;
const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 'cutt.ly', 't.co', 'is.gd', 'rb.gy', 'shorturl.at', 'n9.cl', 'acortar.link']);
const RISKY_TLD = /\.(top|xyz|click|icu|cfd|sbs|buzz|quest|zip|mov|tk|ml|gq)$/;

export interface Analysis {
  verdict: Verdict;
  reasons: string[];
}

export function officialBrand(domain: string): string | null {
  for (const [official, brand] of Object.entries(OFFICIAL_DOMAINS)) {
    if (domain === official || domain.endsWith(`.${official}`)) return brand;
  }
  return null;
}

/** true si a y b difieren en, como máximo, una letra. */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const skipA = a.length >= b.length ? 1 : 0;
  const skipB = b.length >= a.length ? 1 : 0;
  return a.slice(i + skipA) === b.slice(i + skipB);
}

function imitatedBrand(domain: string): string | null {
  // Sustituciones típicas: banc0lombia, n3qui, dav1plata.
  const plain = domain.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  const joined = plain.replace(/[-_.]/g, '');
  const tokens = plain.split(/[-_.]/);
  return BRANDS.find((b) => joined.includes(b) || tokens.some((t) => oneEditApart(t, b))) ?? null;
}

/** Analiza una URL. `rawInput` permite ver señales que la anonimización elimina. */
export function analyzeUrl(url: string, rawInput = url): Analysis {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { verdict: 'unknown', reasons: ['No parece un enlace web.'] };
  }
  const domain = parsed.hostname.replace(/\.+$/, '');
  const hasUserInfo = /^([a-z]+:\/\/)?[^/?#\s]*@/i.test(rawInput.trim());

  const official = officialBrand(domain);
  if (official && !hasUserInfo) {
    return { verdict: 'safe', reasons: [`Pertenece al dominio oficial de ${official}.`] };
  }

  const reasons: string[] = [];
  let score = 0;
  const flag = (points: number, reason: string) => {
    score += points;
    reasons.push(reason);
  };

  const brand = imitatedBrand(domain);
  if (brand) flag(3, `El dominio usa o imita el nombre "${brand}", pero no es el oficial.`);
  if (hasUserInfo) flag(3, 'Usa "@" para disfrazar el sitio real al que te lleva.');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(domain) || domain.startsWith('[')) flag(3, 'Usa una dirección IP en lugar de un nombre.');
  if (domain.split('.').some((p) => p.startsWith('xn--'))) flag(3, 'Usa caracteres que imitan letras normales.');
  if (!/^[a-z0-9_.[\]:-]+$/.test(domain)) flag(3, 'El dominio tiene caracteres extraños.');
  if (SHORTENERS.has(domain)) flag(2, 'Es un enlace acortado: oculta el destino.');
  if (RISKY_TLD.test(domain)) flag(2, 'Termina en una extensión frecuente en fraudes.');
  if (BAIT.test(`${domain}${parsed.pathname}`.toLowerCase())) flag(1, 'Incluye palabras de gancho (premio, bloqueo, verificación...).');
  if ((domain.match(/-/g)?.length ?? 0) >= 3) flag(1, 'El dominio tiene demasiados guiones.');
  if (parsed.protocol === 'http:') flag(1, 'La conexión no es cifrada (http).');

  return { verdict: score >= 2 ? 'suspicious' : 'unknown', reasons };
}

export interface MessageAnalysis {
  /** Fragmentos del mensaje que parecen enlaces. */
  links: string[];
  warnings: string[];
}

/** Revisa el texto de un SMS o WhatsApp. No sale del equipo. */
export function analyzeMessage(text: string): MessageAnalysis {
  const links = [...text.matchAll(/(?:https?:\/\/|\bwww\.)[^\s<>"']+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"']*)?/gi)]
    .filter((m) => text[m.index - 1] !== '@' || /^(https?:|www\.)/i.test(m[0])) // no tomar correos
    .map((m) => m[0].replace(/[.,;:!?)\]]+$/, ''));
  // Los avisos se buscan en el texto sin los enlaces (esos se analizan aparte).
  const prose = links.reduce((t, link) => t.replace(link, ' '), text);
  const plain = prose.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const warnings: string[] = [];
  if (/(clave|contrasena|codigo|token|pin)\b/.test(plain)) warnings.push('Habla de claves o códigos. Ninguna entidad te los pide por mensaje.');
  if (/(urgente|inmediat|bloquead|suspendid|ultimo aviso|hoy mismo|24 horas)/.test(plain)) warnings.push('Te presiona con urgencia o amenazas.');
  if (/(ganaste|premio|bono|regalo|subsidio|fuiste seleccionad)/.test(plain)) warnings.push('Promete dinero o premios que no pediste.');
  if (/(consigna|transfiere|envia).{0,30}(\$|pesos|dinero|plata)/.test(plain)) warnings.push('Te pide enviar dinero.');
  return { links: [...new Set(links)], warnings };
}
