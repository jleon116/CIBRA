// Todo lo que sale del equipo pasa por este archivo.
import { anonymizeUrl, sha256Hex, type CheckResponse, type Entitlements, type HashCheckResponse } from '@cibra/shared';
import { createClient } from '@supabase/supabase-js';
import { deviceInfo, inApp, type Finding, type ScanSummary } from './native.ts';
import { reportEvents } from './telemetry.ts';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const apiUrl = (import.meta.env.VITE_CIBRA_API_URL as string | undefined)?.replace(/\/+$/, '');

export const supabase = url && key ? createClient(url, key) : null;

export const FREE: Entitlements = {
  plan: 'free',
  shows_ads: true,
  priority_checks: false,
  extended_alerts: false,
  shared_protection: false,
  via_group: false,
  plan_expires_at: null,
  ad_free_until: null,
  rewards: [],
};

const MESSAGES: Record<string, string> = {
  invalid_code: 'Ese código no existe o ya venció.',
  code_exhausted: 'Ese código ya alcanzó su límite de usos.',
  too_many_attempts: 'Demasiados intentos. Espera 15 minutos.',
  group_full: 'Ese grupo ya no tiene cupos.',
  already_member: 'Ya haces parte de ese grupo.',
  plan_total_required: 'Esta función necesita CIBRA Total.',
  'Invalid login credentials': 'Correo o contraseña incorrectos.',
  'User already registered': 'Ese correo ya tiene una cuenta.',
};

export function explain(error: unknown): string {
  const raw = typeof error === 'string' ? error : ((error as { message?: string })?.message ?? '');
  const known = Object.entries(MESSAGES).find(([code]) => raw.includes(code));
  if (known) return known[1];
  if (/fetch|network/i.test(raw)) return 'No hay conexión con el servidor. Revisa tu internet.';
  return raw || 'Algo salió mal. Inténtalo de nuevo.';
}

export async function api<T>(path: string, body?: unknown): Promise<T | null> {
  if (!apiUrl) return null;
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  const send = (auth?: string) =>
    fetch(`${apiUrl}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  try {
    let res = await send(token);
    if (res.status === 401) res = await send(); // sesión vencida: se consulta sin cuenta
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null; // sin internet quedan las reglas locales
  }
}

export const apiGet = <T>(path: string) => api<T>(path);

export interface SupportReport {
  tipo: 'fallo' | 'falso_positivo' | 'pregunta' | 'otro';
  mensaje: string;
  correo: string;
  acepto: boolean;
  version: string;
  sistema: string;
}

/** Envía un reporte de soporte; llega por correo al equipo de Cibra. */
export async function sendSupport(report: SupportReport): Promise<'ok' | 'limit' | 'error' | 'offline'> {
  if (!apiUrl) return 'offline';
  try {
    const res = await fetch(`${apiUrl}/v1/support`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 429) return 'limit';
    return res.ok ? 'ok' : 'error';
  } catch {
    return 'offline';
  }
}
export const setIncidentStatus = async (id: string, status: string) =>
  Boolean(await api(`/v1/incidents/${id}/status`, { status }));

export const remoteCheckUrl = (anonymized: string) => api<CheckResponse>('/v1/check/url', { url: anonymized });

/** Consulta hashes de programas y scripts. Devuelve las rutas que la nube marcó como peligrosas. */
export async function remoteCheckFiles(files: ScanSummary['candidates']): Promise<Finding[]> {
  const found: Finding[] = [];
  for (let i = 0; i < files.length; i += 50) {
    const batch = files.slice(i, i + 50);
    const response = await api<HashCheckResponse>('/v1/check/hashes', { sha256: batch.map((f) => f.sha256) });
    if (!response) break;
    for (const file of batch) {
      const hit = response.results[file.sha256];
      if (hit?.verdict === 'malicious') {
        found.push({ ...file, severity: 'malicious', rule: 'CLOUD_HASH', message: hit.reasons[0] });
      }
    }
  }
  return found;
}

export interface LastScan {
  at: string;
  files: number;
  malicious: number;
  suspicious: number;
}

export const lastScan = (): LastScan | null => JSON.parse(localStorage.getItem('cibra.lastScan') ?? 'null');

export const protectionStatus = (scan: LastScan | null) =>
  !scan ? 'unknown' : scan.malicious ? 'at_risk' : scan.suspicious ? 'attention' : 'protected';

export async function userId(): Promise<string | null> {
  return (await supabase?.auth.getSession())?.data.session?.user.id ?? null;
}

/** Registra este equipo y su estado. Devuelve su id, o null si no hay sesión. */
export async function syncDevice(): Promise<string | null> {
  const uid = await userId();
  if (!supabase || !uid || !inApp) return null;
  const scan = lastScan();
  const state = {
    app_version: __APP_VERSION__,
    protection_status: protectionStatus(scan),
    last_scan_at: scan?.at ?? null,
    threats_found_last_scan: scan ? scan.malicious + scan.suspicious : 0,
    last_seen_at: new Date().toISOString(),
  };
  const slot = `cibra.device.${uid}`;
  const saved = localStorage.getItem(slot);
  if (saved) {
    const { data, error } = await supabase.from('devices').update(state).eq('id', saved).select('id');
    if (error) return null;
    if (data.length) return saved;
  }
  const id = saved ?? crypto.randomUUID();
  localStorage.setItem(slot, id); // antes de insertar: evita duplicados por llamadas simultáneas
  const { error } = await supabase.from('devices').insert({ id, ...(await deviceInfo()), ...state });
  return error && error.code !== '23505' ? null : id;
}

/** Guarda conteos y hashes. Nunca nombres ni rutas de archivos. */
export async function recordScan(summary: ScanSummary, type: 'file' | 'folder') {
  localStorage.setItem('cibra.lastScan', JSON.stringify({
    at: new Date().toISOString(),
    files: summary.files_scanned,
    malicious: summary.findings.filter((f) => f.severity === 'malicious').length,
    suspicious: summary.findings.filter((f) => f.severity === 'suspicious').length,
  } satisfies LastScan));

  void reportEvents(summary.findings.slice(0, 20).map((f) => ({
    rule: f.severity === 'malicious' ? 'FILE_MALICIOUS' : 'FILE_SUSPICIOUS', sha256: f.sha256,
  })));

  const device = await syncDevice();
  if (!supabase || !device) return;
  await supabase.from('scan_events').insert({
    device_id: device,
    scan_type: type,
    files_scanned: summary.files_scanned,
    threats_found: summary.findings.length,
    duration_ms: summary.duration_ms,
  });
  if (summary.findings.length) {
    await supabase.from('detections').insert(summary.findings.slice(0, 100).map((f) => ({
      device_id: device, kind: 'file', sha256: f.sha256, verdict: f.severity, rule_code: f.rule,
    })));
  }
}

export async function recordLink(link: string, verdict: 'suspicious' | 'malicious') {
  const target = anonymizeUrl(link);
  if (!supabase || !target || !(await userId())) return;
  const url_hash = await sha256Hex(target.url);
  void reportEvents([{ rule: verdict === 'malicious' ? 'LINK_MALICIOUS' : 'LINK_SUSPICIOUS', domain: target.domain, url_hash }]);
  await supabase.from('detections').insert({
    kind: 'url', url_hash, domain: target.domain, verdict, rule_code: 'LINK',
  });
}
