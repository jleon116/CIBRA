// API de Cibra. Recibe solo URLs anonimizadas y hashes: nunca archivos.
import {
  analyzeUrl, anonymizeUrl, officialBrand, parseEvent, sha256Hex, MAX_EVENTS, RULES, UUID,
  type CheckResponse, type Entitlements,
} from '@cibra/shared';

interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  CACHE: {
    get(key: string, type: 'json'): Promise<unknown>;
    put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
  };
  LIMIT_ANON: Limiter;
  LIMIT_USER: Limiter;
  LIMIT_PRIORITY: Limiter;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  VIRUSTOTAL_API_KEY?: string;
  LIMIT_VT?: Limiter;
  // Formulario de soporte de la web: se envía por correo con Resend.
  RESEND_API_KEY?: string;
  SUPPORT_TO?: string; // secreto: el correo que recibe los reportes, nunca en el repositorio
  SUPPORT_FROM?: string;
  LIMIT_SUPPORT?: Limiter;
}

interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

interface Threat {
  kind: 'domain' | 'url' | 'sha256';
  value: string;
  name: string;
}

interface Caller {
  userId: string | null;
  entitlements: Entitlements | null;
}

const MAX_BODY = 8 * 1024;
const MAX_EVENTS_BODY = 32 * 1024;
const MAX_HASHES = 50;
const SHA256 = /^[0-9a-f]{64}$/;
// La API pública de VirusTotal permite 4 consultas por minuto y 500 al día.
const VT_PER_REQUEST = 4;
const VT_TTL = 24 * 3600;

class HttpError extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

const headers = {
  'access-control-allow-origin': '*', // sin cookies: la sesión viaja en Authorization
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

const hasDatabase = (env: Env) => Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY);

async function identify(request: Request, env: Env): Promise<Caller> {
  const auth = request.headers.get('authorization');
  if (!auth) return { userId: null, entitlements: null };
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) throw new HttpError(503, 'auth_not_configured');

  // Supabase verifica la firma del token; el plan sale de la base de datos, nunca del cliente.
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/get_my_entitlements`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: auth, 'content-type': 'application/json' },
    body: '{}',
  });
  if (res.status === 401 || res.status === 403) throw new HttpError(401, 'invalid_session');
  if (!res.ok) throw new HttpError(503, 'database_unavailable');

  // El token ya fue validado: es seguro leer su identificador.
  const payload = auth.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/') ?? '';
  const userId = (JSON.parse(atob(payload)) as { sub: string }).sub;
  return { userId, entitlements: (await res.json()) as Entitlements };
}

async function enforceLimit(limiter: Limiter, key: string) {
  if (!(await limiter.limit({ key })).success) throw new HttpError(429, 'rate_limited');
}

async function authorize(request: Request, env: Env): Promise<Caller> {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  // Tope general por IP antes de consultar la sesión (frena tokens falsos en masa).
  await enforceLimit(env.LIMIT_PRIORITY, `ip:${ip}`);
  const caller = await identify(request, env);
  if (!caller.userId) await enforceLimit(env.LIMIT_ANON, `anon:${ip}`);
  else if (!caller.entitlements?.priority_checks) await enforceLimit(env.LIMIT_USER, `user:${caller.userId}`);
  return caller;
}

async function readJson(request: Request, limit = MAX_BODY): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > limit) throw new HttpError(413, 'body_too_large');
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object') return body as Record<string, unknown>;
  } catch {
    // se informa abajo
  }
  throw new HttpError(400, 'invalid_json');
}

/** Los valores de `filter` deben venir ya validados: se insertan en la consulta. */
async function findThreats(env: Env, filter: string): Promise<Threat[]> {
  const key = env.SUPABASE_SECRET_KEY!;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/threats?select=kind,value,name&active=eq.true&${filter}`, {
    headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }) },
  });
  if (!res.ok) throw new Error(`threats ${res.status}`);
  return (await res.json()) as Threat[];
}

const cached = async (env: Env, key: string): Promise<CheckResponse | null> => {
  try {
    return (await env.CACHE.get(key, 'json')) as CheckResponse | null;
  } catch {
    return null;
  }
};

/** La caché es opcional: si se agota la cuota de KV, la consulta sigue funcionando. */
const remember = (env: Env, ctx: Ctx, key: string, value: CheckResponse, ttl: number) =>
  ctx.waitUntil(env.CACHE.put(key, JSON.stringify(value), { expirationTtl: ttl }).catch(() => {}));

interface VtStats {
  malicious?: number;
  suspicious?: number;
  harmless?: number;
  undetected?: number;
}

/**
 * Pregunta a VirusTotal por un hash o un dominio. Solo consulta: nunca sube archivos ni URLs.
 * Devuelve `undefined` si no se pudo preguntar (sin llave, sin cupo o error); así no se guarda nada.
 */
async function askVirusTotal(env: Env, ctx: Ctx, path: string): Promise<CheckResponse | undefined> {
  const key = `vt:${path}`;
  const hit = await cached(env, key);
  if (hit) return hit;
  if (!env.VIRUSTOTAL_API_KEY) return undefined;
  if (env.LIMIT_VT && !(await env.LIMIT_VT.limit({ key: 'vt' })).success) return undefined;
  let stats: VtStats | null;
  try {
    const res = await fetch(`https://www.virustotal.com/api/v3/${path}`, {
      headers: { 'x-apikey': env.VIRUSTOTAL_API_KEY, accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404) stats = null;
    else if (!res.ok) return undefined;
    else stats = ((await res.json()) as { data?: { attributes?: { last_analysis_stats?: VtStats } } })
      .data?.attributes?.last_analysis_stats ?? null;
  } catch {
    return undefined;
  }
  const result = vtVerdict(stats);
  remember(env, ctx, key, result, VT_TTL);
  return result;
}

/** Pocas detecciones no bastan para condenar, y ninguna tampoco prueba que algo sea seguro. */
function vtVerdict(stats: VtStats | null): CheckResponse {
  const bad = stats?.malicious ?? 0;
  const odd = stats?.suspicious ?? 0;
  const total = bad + odd + (stats?.harmless ?? 0) + (stats?.undetected ?? 0);
  if (bad >= 3) {
    return { verdict: 'malicious', reasons: [`VirusTotal: ${bad} de ${total} antivirus lo marcan como peligroso.`], source: 'virustotal' };
  }
  if (bad + odd > 0) {
    return { verdict: 'suspicious', reasons: [`VirusTotal: ${bad + odd} de ${total} antivirus lo ven sospechoso.`], source: 'virustotal' };
  }
  return { verdict: 'unknown', reasons: [], source: 'virustotal' };
}

const RANK = { safe: 0, unknown: 0, suspicious: 1, malicious: 2 } as const;

async function checkUrl(env: Env, ctx: Ctx, input: unknown): Promise<CheckResponse> {
  if (typeof input !== 'string' || input.length > 2048) throw new HttpError(400, 'invalid_url');
  // Se vuelve a anonimizar por si el cliente no lo hizo.
  const target = anonymizeUrl(input);
  if (!target) throw new HttpError(400, 'invalid_url');

  const urlHash = await sha256Hex(target.url);
  const key = `url:${urlHash}`;
  const hit = await cached(env, key);
  if (hit) return { ...hit, source: 'cache' };

  const heuristic: CheckResponse = { ...analyzeUrl(target.url), source: 'heuristic' };
  let result = heuristic;
  let complete = true;

  if (hasDatabase(env) && !officialBrand(target.domain)) {
    // El dominio y sus padres: a.b.malo.co → a.b.malo.co, b.malo.co, malo.co
    const labels = target.domain.split('.');
    const domains = labels.slice(0, -1).map((_, i) => labels.slice(i).join('.')).filter((d) => /^[a-z0-9_.-]+$/.test(d));
    const clauses = [`and(kind.eq.url,value.eq.${urlHash})`];
    if (domains.length) clauses.push(`and(kind.eq.domain,value.in.(${domains.map((d) => `"${d}"`).join(',')}))`);
    try {
      const [threat] = await findThreats(env, `or=${encodeURIComponent(`(${clauses.join(',')})`)}`);
      if (threat) {
        result = { verdict: 'malicious', reasons: [`Reportado en la lista de amenazas: ${threat.name}.`, ...heuristic.reasons], source: 'database' };
      }
    } catch {
      complete = false; // sin base de datos se responde con heurística y no se guarda en caché
    }
  }

  if (result.verdict !== 'malicious' && !officialBrand(target.domain)) {
    // A VirusTotal va solo el dominio: ni la ruta ni los parámetros.
    const vt = await askVirusTotal(env, ctx, `domains/${target.domain}`);
    if (vt && RANK[vt.verdict] > RANK[result.verdict]) result = { ...vt, reasons: [...vt.reasons, ...result.reasons] };
  }

  if (complete) remember(env, ctx, key, result, 300);
  return result;
}

async function checkHashes(env: Env, ctx: Ctx, input: unknown): Promise<Record<string, CheckResponse>> {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_HASHES
      || !input.every((h) => typeof h === 'string' && SHA256.test(h))) {
    throw new HttpError(400, 'invalid_sha256');
  }
  const unique = [...new Set(input as string[])];
  const results: Record<string, CheckResponse> = {};
  const misses: string[] = [];
  await Promise.all(unique.map(async (h) => {
    const hit = await cached(env, `sha:${h}`);
    if (hit) results[h] = { ...hit, source: 'cache' };
    else misses.push(h);
  }));
  if (!misses.length) return results;

  if (!hasDatabase(env)) throw new HttpError(503, 'database_unavailable');
  let threats: Threat[];
  try {
    threats = await findThreats(env, `kind=eq.sha256&value=in.(${misses.join(',')})`);
  } catch {
    throw new HttpError(503, 'database_unavailable');
  }

  const byHash = new Map(threats.map((t) => [t.value, t]));
  for (const h of misses) {
    const threat = byHash.get(h);
    results[h] = threat
      ? { verdict: 'malicious', reasons: [`Coincide con una amenaza conocida: ${threat.name}.`], source: 'database' }
      : { verdict: 'unknown', reasons: [], source: 'database' };
    // Solo se guardan los positivos: cuidar la cuota de escrituras de KV.
    if (threat) remember(env, ctx, `sha:${h}`, results[h], 3600);
  }

  // Lo que la lista propia no conoce se pregunta a VirusTotal, sin pasar del cupo por consulta.
  let asked = 0;
  for (const h of misses) {
    if (results[h].verdict !== 'unknown') continue;
    let vt = await cached(env, `vt:files/${h}`);
    if (!vt && env.VIRUSTOTAL_API_KEY && asked < VT_PER_REQUEST) {
      asked += 1;
      vt = (await askVirusTotal(env, ctx, `files/${h}`)) ?? null;
    }
    if (vt && vt.verdict !== 'unknown') results[h] = vt;
  }
  return results;
}

/** Protección ampliada (Plus/Total): deja constancia de las amenazas consultadas. */
function raiseAlert(env: Env, ctx: Ctx, caller: Caller, title: string, detail: string) {
  if (!hasDatabase(env) || !caller.userId || !caller.entitlements?.extended_alerts) return;
  const key = env.SUPABASE_SECRET_KEY!;
  ctx.waitUntil(fetch(`${env.SUPABASE_URL}/rest/v1/alerts`, {
    method: 'POST',
    headers: {
      apikey: key,
      ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }),
      'content-type': 'application/json',
    },
    body: JSON.stringify({ user_id: caller.userId, severity: 'critical', title, body: detail }),
  }).catch(() => {}));
}

const DATABASE_ERRORS: Record<string, number> = {
  consent_required: 403,
  device_not_found: 404,
  too_many_events: 429,
};

async function rpc(env: Env, name: string, args: unknown, headers: Record<string, string>): Promise<unknown> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (res.ok) return res.json();
  const message = ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? '';
  const known = Object.entries(DATABASE_ERRORS).find(([code]) => message.includes(code));
  if (known) throw new HttpError(known[1], known[0]);
  throw new HttpError(503, 'database_unavailable');
}

/** Exige sesión. Las lecturas van con el token de la persona: la base de datos decide qué ve. */
async function requireSession(request: Request, env: Env) {
  const caller = await authorize(request, env);
  if (!caller.userId) throw new HttpError(401, 'invalid_session');
  return {
    userId: caller.userId,
    asUser: { apikey: env.SUPABASE_PUBLISHABLE_KEY!, authorization: request.headers.get('authorization')! },
  };
}

/** Telemetría EDR/red: valida, deriva la gravedad de la regla y la base de datos correlaciona. */
async function ingest(request: Request, env: Env) {
  const { userId } = await requireSession(request, env);
  if (!hasDatabase(env)) throw new HttpError(503, 'database_unavailable');
  const body = await readJson(request, MAX_EVENTS_BODY);
  if (typeof body.device_id !== 'string' || !UUID.test(body.device_id)) throw new HttpError(400, 'invalid_device');
  if (!Array.isArray(body.events) || body.events.length === 0 || body.events.length > MAX_EVENTS) {
    throw new HttpError(400, 'invalid_events');
  }
  const events = body.events.map((input) => {
    const event = parseEvent(input);
    if (!event) throw new HttpError(400, 'invalid_events');
    const { type, severity } = RULES[event.rule];
    return { ...event, event_type: type, severity };
  });
  const key = env.SUPABASE_SECRET_KEY!;
  return rpc(env, 'ingest_events', { p_user: userId, p_device: body.device_id, p_events: events },
    { apikey: key, ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }) });
}

// Noticias de seguridad en español para la página de descarga: solo titular, enlace, fuente y fecha.
export interface NewsItem {
  title: string;
  url: string;
  source: string;
  published: string;
}

export const FEEDS = [
  { source: 'WeLiveSecurity', url: 'https://www.welivesecurity.com/es/rss/feed/', host: 'welivesecurity.com' },
  { source: 'Kaspersky', url: 'https://latam.kaspersky.com/blog/feed/', host: 'kaspersky.com' },
];
const NEWS_KEY = 'news:v1';
const PER_SOURCE = 3;
const MAX_FEED = 512 * 1024;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const clean = (raw: string) => raw
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]*>/g, '')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
  })
  .replace(/\s+/g, ' ')
  .trim();

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '';

export function parseFeed(xml: string, feed: (typeof FEEDS)[number]): NewsItem[] {
  const items: NewsItem[] = [];
  for (const chunk of xml.split(/<item[\s>]/i).slice(1)) {
    const title = clean(tag(chunk, 'title')).replace(/\s*\|\s*Blog oficial de Kaspersky$/i, '').slice(0, 180);
    const link = clean(tag(chunk, 'link'));
    const date = new Date(clean(tag(chunk, 'pubDate')));
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      continue;
    }
    const host = url.hostname;
    if (!title || url.protocol !== 'https:' || Number.isNaN(date.getTime())) continue;
    if (host !== feed.host && !host.endsWith(`.${feed.host}`)) continue;
    items.push({ title, url: url.href, source: feed.source, published: date.toISOString() });
  }
  return items.sort((a, b) => b.published.localeCompare(a.published)).slice(0, PER_SOURCE);
}

async function readFeed(feed: (typeof FEEDS)[number]): Promise<NewsItem[]> {
  const res = await fetch(feed.url, {
    headers: { 'user-agent': 'CibraNews/1.0 (+https://cibra.cibra-worker.workers.dev)', accept: 'application/rss+xml, text/xml' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  return parseFeed((await res.text()).slice(0, MAX_FEED), feed);
}

async function news(env: Env, ctx: Ctx) {
  const cached = (await env.CACHE.get(NEWS_KEY, 'json').catch(() => null)) as { items: NewsItem[] } | null;
  if (cached) return cached;
  const lists = await Promise.all(FEEDS.map((feed) => readFeed(feed).catch(() => [])));
  const items = lists.flat().sort((a, b) => b.published.localeCompare(a.published));
  const body = { items, updated: new Date().toISOString() };
  // Si todas fallan se reintenta pronto; si no, la lista dura una hora.
  ctx.waitUntil(env.CACHE.put(NEWS_KEY, JSON.stringify(body), { expirationTtl: items.length ? 3600 : 120 }).catch(() => {}));
  return body;
}

const SUPPORT_KINDS: Record<string, string> = {
  fallo: 'Fallo',
  falso_positivo: 'Falso positivo',
  pregunta: 'Pregunta',
  otro: 'Otro',
};
const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,24}$/i;

// Quita caracteres de control (menos saltos de línea) y recorta.
function cleanField(value: unknown, max: number, multiline = false): string {
  if (typeof value !== 'string') return '';
  const pattern = multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g;
  return value.replace(pattern, ' ').trim().slice(0, max);
}

async function support(request: Request, env: Env): Promise<{ ok: true }> {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  await enforceLimit(env.LIMIT_SUPPORT ?? env.LIMIT_ANON, `support:${ip}`);
  const body = await readJson(request);
  // Campo trampa: las personas no lo ven; si viene lleno es un bot y se descarta en silencio.
  if (cleanField(body.web, 200)) return { ok: true };

  const kind = SUPPORT_KINDS[body.tipo as string];
  const message = cleanField(body.mensaje, 3000, true);
  const email = cleanField(body.correo, 254);
  const version = cleanField(body.version, 40);
  const system = cleanField(body.sistema, 80);
  if (!kind || message.length < 10) throw new HttpError(400, 'invalid_report');
  if (email && (!EMAIL.test(email) || body.acepto !== true)) throw new HttpError(400, 'invalid_email');
  if (!env.RESEND_API_KEY || !env.SUPPORT_TO) throw new HttpError(503, 'support_not_configured');

  const text = [
    `Tipo: ${kind}`,
    `Versión de Cibra: ${version || 'no indicada'}`,
    `Sistema: ${system || 'no indicado'}`,
    `Correo para responder: ${email || 'no dejó correo'}`,
    '',
    message,
  ].join('\n');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.SUPPORT_FROM ?? 'Soporte Cibra <onboarding@resend.dev>',
      to: [env.SUPPORT_TO],
      subject: `[Cibra] ${kind}: ${message.split('\n')[0].slice(0, 60)}`,
      text,
      ...(email ? { reply_to: email } : {}),
    }),
  });
  if (!res.ok) {
    console.error(`resend ${res.status}`);
    throw new HttpError(502, 'support_unavailable');
  }
  return { ok: true };
}

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const { pathname } = new URL(request.url);
    try {
      if (request.method === 'GET' && pathname === '/v1/health') {
        return json({ ok: true, database: hasDatabase(env) });
      }
      if (request.method === 'GET' && pathname === '/v1/news') {
        return Response.json(await news(env, ctx), { headers: { ...headers, 'cache-control': 'public, max-age=900' } });
      }
      if (request.method === 'GET' && pathname === '/v1/me') {
        const caller = await authorize(request, env);
        if (!caller.userId) throw new HttpError(401, 'invalid_session');
        return json(caller.entitlements);
      }
      if (request.method === 'POST' && pathname === '/v1/check/url') {
        const caller = await authorize(request, env);
        const body = await readJson(request);
        const result = await checkUrl(env, ctx, body.url);
        if (result.verdict === 'malicious') {
          raiseAlert(env, ctx, caller, 'Enlace peligroso detectado', `Dominio: ${anonymizeUrl(body.url as string)!.domain}`);
        }
        return json(result);
      }
      if (request.method === 'POST' && pathname === '/v1/check/hashes') {
        const caller = await authorize(request, env);
        const results = await checkHashes(env, ctx, (await readJson(request)).sha256);
        const bad = Object.values(results).filter((r) => r.verdict === 'malicious').length;
        if (bad) raiseAlert(env, ctx, caller, 'Archivo peligroso detectado', `Coincidencias: ${bad}`);
        return json({ results });
      }
      if (request.method === 'POST' && pathname === '/v1/events') {
        return json(await ingest(request, env));
      }
      if (request.method === 'POST' && pathname === '/v1/support') {
        return json(await support(request, env));
      }
      if (request.method === 'GET' && pathname === '/v1/incidents') {
        const { asUser } = await requireSession(request, env);
        return json(await rpc(env, 'get_incidents', {}, asUser));
      }
      const status = pathname.match(/^\/v1\/incidents\/([^/]+)\/status$/);
      if (request.method === 'POST' && status) {
        const { asUser } = await requireSession(request, env);
        const next = (await readJson(request)).status;
        if (!UUID.test(status[1]) || !['open', 'acknowledged', 'resolved'].includes(next as string)) {
          throw new HttpError(400, 'invalid_status');
        }
        const updated = await rpc(env, 'set_incident_status', { p_id: status[1], p_status: next }, asUser);
        if (!updated) throw new HttpError(404, 'not_found');
        return json({ ok: true });
      }
      return json({ error: 'not_found' }, 404);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error(error instanceof Error ? error.message : 'error');
      return json({ error: 'internal_error' }, 500);
    }
  },
};
