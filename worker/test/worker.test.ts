import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker, { type Env } from '../src/index.ts';

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

const EICAR = '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f';
const token = `x.${btoa(JSON.stringify({ sub: 'user-1' }))}.y`;

function setup({ threats = [] as object[], plan = 'free', down = false, database = true, limited = false } = {}) {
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
  };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (down) return new Response('', { status: 500 });
    if (String(url).includes('/rpc/')) {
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
