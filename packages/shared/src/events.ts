// Eventos de seguridad (EDR y red) e incidentes (XDR).
// Del equipo solo salen códigos, hashes, dominios y el tipo de carpeta: nunca rutas ni nombres.

export type Severity = 'low' | 'medium' | 'high' | 'critical';

/** El tipo y la gravedad salen de la regla: el cliente no puede inflarlos. */
export const RULES = {
  RANSOM_ENCRYPT: { type: 'ransomware_activity', severity: 'critical' },
  CANARY: { type: 'canary_modified', severity: 'critical' },
  MASS_CHANGE: { type: 'mass_change', severity: 'medium' },
  SYSTEM_IMPERSONATION: { type: 'suspicious_process', severity: 'high' },
  DOUBLE_EXTENSION_PROCESS: { type: 'suspicious_process', severity: 'high' },
  RTLO_PROCESS: { type: 'suspicious_process', severity: 'high' },
  TEMP_EXECUTABLE: { type: 'suspicious_process', severity: 'low' },
  PERSISTENCE_RISKY: { type: 'persistence_added', severity: 'high' },
  PERSISTENCE_NEW: { type: 'persistence_added', severity: 'medium' },
  FILE_MALICIOUS: { type: 'malicious_file', severity: 'high' },
  FILE_SUSPICIOUS: { type: 'malicious_file', severity: 'medium' },
  LINK_MALICIOUS: { type: 'dangerous_link', severity: 'high' },
  LINK_SUSPICIOUS: { type: 'dangerous_link', severity: 'medium' },
} as const;

export type RuleCode = keyof typeof RULES;

export const LOCATIONS = ['temp', 'downloads', 'documents', 'appdata', 'startup', 'program_files', 'system', 'other'] as const;
export const ACTIONS = ['none', 'process_killed', 'file_quarantined'] as const;

/** POST /v1/events */
export interface SecurityEvent {
  /** UUID creado en el equipo: reenviar el mismo evento no lo duplica. */
  event_uid: string;
  rule: RuleCode;
  occurred_at: string;
  action: (typeof ACTIONS)[number];
  sha256?: string;
  /** Solo para enlaces. */
  domain?: string;
  url_hash?: string;
  location?: (typeof LOCATIONS)[number];
}

export interface IngestRequest {
  device_id: string;
  events: SecurityEvent[];
}

export const MAX_EVENTS = 50;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;
const DOMAIN = /^(?=.{1,253}$)[a-z0-9_-]+(\.[a-z0-9_-]+)+$/;

/** Acepta solo los campos previstos y con su formato. Devuelve null si algo no cuadra. */
export function parseEvent(input: unknown): SecurityEvent | null {
  if (!input || typeof input !== 'object') return null;
  const e = input as Record<string, unknown>;
  const { event_uid, rule, occurred_at, action = 'none', sha256, domain, url_hash, location } = e;
  if (typeof event_uid !== 'string' || !UUID.test(event_uid)) return null;
  if (typeof rule !== 'string' || !Object.hasOwn(RULES, rule)) return null;
  if (typeof occurred_at !== 'string' || occurred_at.length > 40 || Number.isNaN(Date.parse(occurred_at))) return null;
  if (!ACTIONS.includes(action as SecurityEvent['action'])) return null;
  if (sha256 != null && (typeof sha256 !== 'string' || !SHA256.test(sha256))) return null;
  if (url_hash != null && (typeof url_hash !== 'string' || !SHA256.test(url_hash))) return null;
  if (domain != null && (typeof domain !== 'string' || !DOMAIN.test(domain))) return null;
  if (location != null && !LOCATIONS.includes(location as never)) return null;

  const link = rule.startsWith('LINK_');
  return {
    event_uid: event_uid.toLowerCase(),
    rule: rule as RuleCode,
    occurred_at: new Date(occurred_at).toISOString(),
    action: action as SecurityEvent['action'],
    ...(!link && sha256 ? { sha256: sha256 as string } : {}),
    ...(link && domain ? { domain: domain as string } : {}),
    ...(link && url_hash ? { url_hash: url_hash as string } : {}),
    ...(location ? { location: location as SecurityEvent['location'] } : {}),
  };
}

export interface IncidentEvent {
  rule: RuleCode;
  severity: Severity;
  occurred_at: string;
  action: SecurityEvent['action'];
  domain: string | null;
  sha256: string | null;
  location: string | null;
  device_name: string | null;
  member_name: string | null;
}

export interface Incident {
  id: string;
  scope: 'user' | 'group';
  rule_code: string;
  severity: Severity;
  status: 'open' | 'acknowledged' | 'resolved';
  first_seen: string;
  last_seen: string;
  /** Vacío en el plan Free. */
  events: IncidentEvent[];
}

/** GET /v1/incidents */
export interface IncidentsResponse {
  level: 'basic' | 'edr' | 'xdr';
  incidents: Incident[];
}
