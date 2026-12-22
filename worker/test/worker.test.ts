import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker, { type Env } from '../src/index.ts';

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

const EICAR = '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f';
const token = `x.${btoa(JSON.stringify({ sub: 'user-1' }))}.y`;

function setup({ threats = [] as object[], plan = 'free', down = false, database = true, limited = false,
  vt = undefined as Record<string, object> | undefined } = {}) {
  const kv = new Map<string, string>();
  const calls: { url: string; init?: RequestInit }[] = [];
  const pending: Promise<unknown>[] = [];
  const allow = { limit: async () => ({ success: !limited }) };
  const env: Env = {
    CACHE: {
      get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)!) : null),
      put: async (k, v) => void kv.set(k, v),
    },
    LIMIT_ANON: allow, LIMIT_USER: allow, LIMIT_PRIORITY: allow,
    SUPABASE_URL: 'https://db.example',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    SUPABASE_SECRET_KEY: database ? 'sb_secret_test' : undefined,
    VIRUSTOTAL_API_KEY: vt ? 'vt_test' : undefined,
  };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (down) return new Response('', { status: 500 });
    if (String(url).startsWith('https://www.virustotal.com/api/v3/')) {
      const stats = vt?.[String(url).slice('https://www.virustotal.com/api/v3/'.length)];
      return stats ? Response.json({ data: { attributes: { last_analysis_stats: stats } } }) : new Response('', { status: 404 });
    }
    if (String(url).includes('/rpc/get_my_entitlements')) {
      const ok = (init?.headers as Record<string, string>).authorization === `Bearer ${token}`;
      const premium = plan !== 'free';
      return ok ? Response.json({ plan, priority_checks: premium, extended_alerts: premium }) : new Response('', { status: 401 });
    }
    return Response.json(String(url).includes('/threats') ? threats : {});
  }) as typeof fetch;

  const call = async (path: string, body?: unknown, auth?: string) => {
    const res = await worker.fetch(
      new Request(`https://api.example${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: auth ? { authorization: `Bearer ${auth}` } : {},
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      }),
      env,
      { waitUntil: (p) => void pending.push(p) },
    );
    await Promise.all(pending);
    return { status: res.status, data: (await res.json()) as any };
  };
  return { call, calls, kv };
}

test('URL en la lista de amenazas: maliciosa, cacheada y sin datos personales', async () => {
  const { call, calls, kv } = setup({ threats: [{ kind: 'domain', value: 'malo.example', name: 'Falso' }] });
  const body = { url: 'https://a.malo.example/p?cel=3001234567' };
  assert.equal((await call('/v1/check/url', body)).data.verdict, 'malicious');
  assert.equal((await call('/v1/check/url', body)).data.source, 'cache');
  assert.equal(calls.length, 1);
  assert.match(decodeURIComponent(calls[0].url), /value\.in\.\("a\.malo\.example","malo\.example"\)/);
  assert.doesNotMatch(calls[0].url + [...kv.values()].join(), /3001234567/);
});

test('un dominio con caracteres raros no altera la consulta', async () => {
  const { call, calls } = setup();
  assert.equal((await call('/v1/check/url', { url: 'https://a),kind.neq.x(.example' })).status, 200);
  assert.doesNotMatch(decodeURIComponent(calls[0]?.url ?? ''), /neq/);
});

test('sin base de datos responde con heurística y no la guarda como definitiva', async () => {
  const { call, kv } = setup({ down: true });
  const { data } = await call('/v1/check/url', { url: 'https://nequi-premios.example' });
  assert.equal(data.verdict, 'suspicious');
  assert.equal(data.source, 'heuristic');
  assert.equal(kv.size, 0);
});

test('hashes: detecta EICAR y valida la entrada', async () => {
  const { call } = setup({ threats: [{ kind: 'sha256', value: EICAR, name: 'EICAR-Test-File' }] });
  const { data } = await call('/v1/check/hashes', { sha256: [EICAR, 'a'.repeat(64)] });
  assert.equal(data.results[EICAR].verdict, 'malicious');
  assert.equal(data.results['a'.repeat(64)].verdict, 'unknown');
  for (const bad of [{ sha256: [] }, { sha256: ['x'] }, { sha256: Array(51).fill(EICAR) }, 'no-json']) {
    assert.equal((await call('/v1/check/hashes', bad)).status, 400);
  }
  assert.equal((await setup({ down: true }).call('/v1/check/hashes', { sha256: [EICAR] })).status, 503);
});

test('el plan sale de Supabase; una sesión falsa se rechaza', async () => {
  const { call } = setup({ plan: 'total' });
  assert.equal((await call('/v1/me', undefined, token)).data.plan, 'total');
  assert.equal((await call('/v1/me', undefined, 'falso')).status, 401);
  assert.equal((await call('/v1/me')).status, 401);
});

test('solo Plus y Total generan alertas', async () => {
  const threats = [{ kind: 'domain', value: 'malo.example', name: 'Falso' }];
  for (const [plan, expected] of [['free', 0], ['plus', 1]] as const) {
    const { call, calls } = setup({ threats, plan });
    await call('/v1/check/url', { url: 'https://malo.example' }, token);
    assert.equal(calls.filter((c) => c.url.endsWith('/alerts')).length, expected, plan);
  }
});

test('límite de peticiones', async () => {
  assert.equal((await setup({ limited: true }).call('/v1/check/url', { url: 'https://a.example' })).status, 429);
});

const DEVICE = '11111111-1111-4111-8111-111111111111';
const event = (extra: object = {}) => ({
  event_uid: '22222222-2222-4222-8222-222222222222', rule: 'RANSOM_ENCRYPT', occurred_at: '2026-12-13T10:00:00Z', ...extra,
});

test('eventos: exige sesión y la gravedad sale de la regla, no del cliente', async () => {
  const { call, calls } = setup();
  assert.equal((await call('/v1/events', { device_id: DEVICE, events: [event()] })).status, 401);
  const sent = event({ severity: 'low', event_type: 'x', path: 'C:/Users/juan/secreto.docx', domain: 'no-va.example' });
  assert.equal((await call('/v1/events', { device_id: DEVICE, events: [sent] }, token)).status, 200);
  const rpcCall = calls.find((c) => c.url.endsWith('/rpc/ingest_events'))!;
  const body = JSON.parse(rpcCall.init!.body as string);
  assert.equal(body.p_user, 'user-1');
  assert.deepEqual(body.p_events[0], {
    event_uid: '22222222-2222-4222-8222-222222222222', rule: 'RANSOM_ENCRYPT', action: 'none',
    occurred_at: '2026-12-13T10:00:00.000Z', event_type: 'ransomware_activity', severity: 'critical',
  });
  assert.doesNotMatch(rpcCall.init!.body as string, /secreto|no-va/);
  assert.equal((rpcCall.init!.headers as Record<string, string>).apikey, 'sb_secret_test');
});

test('eventos: rechaza lo que no cumple el formato', async () => {
  const { call } = setup();
  const bad = [
    { device_id: 'x', events: [event()] },
    { device_id: DEVICE, events: [] },
    { device_id: DEVICE, events: Array(51).fill(event()) },
    ...[{ rule: 'INVENTADA' }, { rule: 'toString' }, { sha256: 'abc' }, { event_uid: '1' }, { action: 'borrar' }, { location: 'C:/x' }]
      .map((extra) => ({ device_id: DEVICE, events: [event(extra)] })),
  ];
  for (const body of bad) assert.equal((await call('/v1/events', body, token)).status, 400, JSON.stringify(body).slice(0, 80));
});

test('incidentes: se leen con el token de la persona y se valida el estado', async () => {
  const { call, calls } = setup();
  assert.equal((await call('/v1/incidents')).status, 401);
  assert.equal((await call('/v1/incidents', undefined, token)).status, 200);
  const read = calls.find((c) => c.url.endsWith('/rpc/get_incidents'))!;
  assert.equal((read.init!.headers as Record<string, string>).authorization, `Bearer ${token}`);
  assert.equal((await call(`/v1/incidents/${DEVICE}/status`, { status: 'borrado' }, token)).status, 400);
  assert.equal((await call('/v1/incidents/1;drop/status', { status: 'resolved' }, token)).status, 400);
});

test('noticias: lee las fuentes, limpia los titulares, descarta enlaces ajenos y usa caché', async () => {
  const kv = new Map<string, string>();
  let fetches = 0;
  const allow = { limit: async () => ({ success: true }) };
  const env: Env = {
    CACHE: { get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)!) : null), put: async (k, v) => void kv.set(k, v) },
    LIMIT_ANON: allow, LIMIT_USER: allow, LIMIT_PRIORITY: allow,
  };
  const item = (title: string, link: string, date: string) =>
    `<item><title><![CDATA[${title}]]></title><link>${link}</link><pubDate>${date}</pubDate></item>`;
  globalThis.fetch = (async (url: string) => {
    fetches += 1;
    if (String(url).includes('kaspersky')) {
      return new Response(`<rss><channel><title>Blog</title>${item('Estafa por SMS &amp; WhatsApp | Blog oficial de Kaspersky', 'https://latam.kaspersky.com/blog/sms/', 'Tue, 15 Dec 2026 20:46:33 +0000')}</channel></rss>`);
    }
    return new Response(`<rss><channel>${[
      item('Falso premio de &#8220;Nequi&#8221;', 'https://www.welivesecurity.com/es/estafas/premio/', 'Mon, 14 Dec 2026 10:00:00 +0000'),
      item('Enlace a otro sitio', 'https://malo.example/x', 'Mon, 14 Dec 2026 11:00:00 +0000'),
      item('Sin https', 'http://www.welivesecurity.com/es/x/', 'Mon, 14 Dec 2026 12:00:00 +0000'),
      item('<b>Sin fecha</b>', 'https://www.welivesecurity.com/es/y/', 'nunca'),
    ].join('')}</channel></rss>`);
  }) as typeof fetch;

  const pending: Promise<unknown>[] = [];
  const get = async () => {
    const res = await worker.fetch(new Request('https://api.example/v1/news'), env, { waitUntil: (p) => void pending.push(p) });
    await Promise.all(pending);
    return { res, data: (await res.json()) as { items: { title: string; url: string; source: string; published: string }[] } };
  };

  const { res, data } = await get();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control')!, /max-age=900/);
  assert.deepEqual(data.items.map((i) => [i.source, i.title]), [
    ['Kaspersky', 'Estafa por SMS & WhatsApp'],
    ['WeLiveSecurity', 'Falso premio de “Nequi”'],
  ]);
  assert.equal(data.items[1].url, 'https://www.welivesecurity.com/es/estafas/premio/');
  assert.equal(fetches, 2);
  await get();
  assert.equal(fetches, 2, 'la segunda visita sale de la caché');
});

const vtCalls = (calls: { url: string; init?: RequestInit }[]) => calls.filter((c) => c.url.includes('virustotal.com'));

test('VirusTotal: hashes que la lista no conoce, con umbral, caché y cupo por consulta', async () => {
  const bad = 'b'.repeat(64);
  const odd = 'c'.repeat(64);
  const { call, calls } = setup({ vt: {
    [`files/${bad}`]: { malicious: 40, suspicious: 0, harmless: 0, undetected: 30 },
    [`files/${odd}`]: { malicious: 1, suspicious: 0, harmless: 0, undetected: 70 },
  } });
  const { data } = await call('/v1/check/hashes', { sha256: [bad, odd, 'd'.repeat(64)] });
  assert.equal(data.results[bad].verdict, 'malicious');
  assert.equal(data.results[bad].source, 'virustotal');
  assert.match(data.results[bad].reasons[0], /40 de 70/);
  assert.equal(data.results[odd].verdict, 'suspicious', 'una sola detección no basta para condenar');
  assert.equal(data.results['d'.repeat(64)].verdict, 'unknown');
  assert.equal(vtCalls(calls).length, 3);
  assert.equal((vtCalls(calls)[0].init!.headers as Record<string, string>)['x-apikey'], 'vt_test');

  await call('/v1/check/hashes', { sha256: [bad, odd, 'd'.repeat(64)] });
  assert.equal(vtCalls(calls).length, 3, 'la segunda vez sale de la caché');

  const many = Array.from({ length: 10 }, (_, i) => String(i).repeat(64));
  await call('/v1/check/hashes', { sha256: many });
  assert.equal(vtCalls(calls).length, 7, 'como mucho 4 consultas nuevas por petición');
});

test('VirusTotal: la lista propia va primero y sin llave no se consulta', async () => {
  const known = setup({ threats: [{ kind: 'sha256', value: EICAR, name: 'EICAR-Test-File' }], vt: {} });
  assert.equal((await known.call('/v1/check/hashes', { sha256: [EICAR] })).data.results[EICAR].source, 'database');
  assert.equal(vtCalls(known.calls).length, 0);
  const off = setup();
  await off.call('/v1/check/hashes', { sha256: ['e'.repeat(64)] });
  await off.call('/v1/check/url', { url: 'https://a.example' });
  assert.equal(vtCalls(off.calls).length, 0);
});

test('VirusTotal: a la consulta de enlaces solo va el dominio', async () => {
  const { call, calls } = setup({ vt: { 'domains/a.peligro.example': { malicious: 12, suspicious: 1, harmless: 50, undetected: 20 } } });
  const { data } = await call('/v1/check/url', { url: 'https://user:clave@a.peligro.example/cuenta/3001234567?doc=123#x' });
  assert.equal(data.verdict, 'malicious');
  assert.equal(data.source, 'virustotal');
  assert.deepEqual(vtCalls(calls).map((c) => c.url), ['https://www.virustotal.com/api/v3/domains/a.peligro.example']);
  await call('/v1/check/url', { url: 'https://www.bancolombia.com/personas' });
  assert.equal(vtCalls(calls).length, 1, 'los sitios oficiales no se consultan');
});

function supportSetup({ configured = true, limited = false, resendOk = true } = {}) {
  const sent: any[] = [];
  const allow = { limit: async () => ({ success: !limited }) };
  const env = {
    CACHE: { get: async () => null, put: async () => {} },
    LIMIT_ANON: allow, LIMIT_USER: allow, LIMIT_PRIORITY: allow, LIMIT_SUPPORT: allow,
    ...(configured ? { RESEND_API_KEY: 're_test', SUPPORT_TO: 'soporte@example.edu' } : {}),
  } as Env;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response('{}', { status: resendOk ? 200 : 500 });
  }) as typeof fetch;
  const send = async (body: unknown) => {
    const res = await worker.fetch(
      new Request('https://api.example/v1/support', { method: 'POST', body: JSON.stringify(body) }),
      env, { waitUntil: () => {} },
    );
    return { status: res.status, data: (await res.json()) as any };
  };
  return { send, sent };
}

test('soporte: el reporte llega por correo con respuesta al usuario', async () => {
  const { send, sent } = supportSetup();
  const r = await send({ tipo: 'falso_positivo', mensaje: 'Marcó mi archivo de\nexcel como sospechoso', correo: 'ana@example.com', acepto: true, version: '0.3.1', sistema: 'Windows 11' });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(sent[0].body.to, ['soporte@example.edu']);
  assert.equal(sent[0].body.reply_to, 'ana@example.com');
  assert.match(sent[0].body.subject, /^\[Cibra\] Falso positivo: Marcó mi archivo de$/);
  assert.match(sent[0].body.text, /Versión de Cibra: 0\.3\.1/);
  assert.match(sent[0].body.text, /excel como sospechoso/);
});

test('soporte: valida los campos y pide autorización si deja correo', async () => {
  const { send, sent } = supportSetup();
  assert.equal((await send({ tipo: 'nada', mensaje: 'un mensaje largo' })).status, 400);
  assert.equal((await send({ tipo: 'fallo', mensaje: 'corto' })).status, 400);
  assert.equal((await send({ tipo: 'fallo', mensaje: 'un mensaje largo', correo: 'no-es-correo' , acepto: true })).status, 400);
  assert.equal((await send({ tipo: 'fallo', mensaje: 'un mensaje largo', correo: 'ana@example.com' })).status, 400);
  assert.equal(sent.length, 0);
  const ok = await send({ tipo: 'fallo', mensaje: 'un mensaje largo sin correo' });
  assert.equal(ok.status, 200);
  assert.equal(sent[0].body.reply_to, undefined);
});

test('soporte: bots, límite y falta de configuración', async () => {
  const trap = supportSetup();
  assert.equal((await trap.send({ tipo: 'fallo', mensaje: 'un mensaje largo', web: 'http://spam' })).status, 200);
  assert.equal(trap.sent.length, 0);
  assert.equal((await supportSetup({ limited: true }).send({ tipo: 'fallo', mensaje: 'un mensaje largo' })).status, 429);
  assert.equal((await supportSetup({ configured: false }).send({ tipo: 'fallo', mensaje: 'un mensaje largo' })).data.error, 'support_not_configured');
  assert.equal((await supportSetup({ resendOk: false }).send({ tipo: 'fallo', mensaje: 'un mensaje largo' })).status, 502);
});
