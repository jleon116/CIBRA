// Cola de eventos de seguridad hacia la nube. Solo con sesión y consentimiento.
import { MAX_EVENTS, type SecurityEvent } from '@cibra/shared';
import { api, supabase, syncDevice, userId } from './cloud.ts';

export const POLICY_VERSION = '2026-12';
const MAX_QUEUE = 200;
const WEEK = 7 * 24 * 3600 * 1000;

export interface Consent {
  cloud: boolean;
  share_group: boolean;
}

const consentKey = (uid: string) => `cibra.consent.${uid}`;
const queueKey = (uid: string) => `cibra.outbox.${uid}`;
const read = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
};

export async function loadConsent(): Promise<Consent> {
  const uid = await userId();
  const none = { cloud: false, share_group: false };
  if (!supabase || !uid) return none;
  const { data, error } = await supabase.from('telemetry_consents').select('cloud,share_group').maybeSingle();
  if (error) return read(consentKey(uid), none); // sin internet vale la última respuesta
  const consent = data ?? none;
  localStorage.setItem(consentKey(uid), JSON.stringify(consent));
  return consent;
}

export async function saveConsent(next: Consent): Promise<void> {
  const uid = await userId();
  if (!supabase || !uid) return;
  const { error } = await supabase.rpc('set_telemetry_consent', {
    p_cloud: next.cloud, p_share: next.share_group, p_policy: POLICY_VERSION,
  });
  if (error) throw error;
  localStorage.setItem(consentKey(uid), JSON.stringify({ ...next, share_group: next.cloud && next.share_group }));
  if (!next.cloud) localStorage.removeItem(queueKey(uid));
}

export type NewEvent = Omit<SecurityEvent, 'event_uid' | 'occurred_at' | 'action'> & Partial<SecurityEvent>;

/** Encola y envía. Sin consentimiento no se guarda ni se envía nada. */
export async function reportEvents(events: NewEvent[]): Promise<void> {
  const uid = await userId();
  if (!uid || !events.length || !(await loadConsent()).cloud) return;
  const ready = events.map((e): SecurityEvent => ({
    action: 'none', occurred_at: new Date().toISOString(), event_uid: crypto.randomUUID(), ...e,
  }));
  localStorage.setItem(queueKey(uid), JSON.stringify([...read<SecurityEvent[]>(queueKey(uid), []), ...ready].slice(-MAX_QUEUE)));
  await flush();
}

let sending = false;

export async function flush(): Promise<void> {
  const uid = await userId();
  if (!uid || sending) return;
  sending = true;
  try {
    for (;;) {
      const queue = read<SecurityEvent[]>(queueKey(uid), []).filter((e) => Date.now() - Date.parse(e.occurred_at) < WEEK);
      const batch = queue.slice(0, MAX_EVENTS);
      if (!batch.length) break;
      const device = await syncDevice();
      if (!device || !(await api('/v1/events', { device_id: device, events: batch }))) break;
      // Se vuelve a leer: pudieron llegar eventos mientras se enviaba.
      const sent = new Set(batch.map((e) => JSON.stringify(e)));
      const rest = read<SecurityEvent[]>(queueKey(uid), []).filter((e) => !sent.has(JSON.stringify(e)));
      localStorage.setItem(queueKey(uid), JSON.stringify(rest));
    }
  } finally {
    sending = false;
  }
}
