import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const legacyGrants = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;
const HASH = 'a'.repeat(64);

for (const [mode, defaults] of [['permisos explícitos', ''], ['permisos heredados', legacyGrants]]) {
  describe(`XDR, ${mode}`, () => {
    const db = new PGlite();
    const users = {};
    const devices = {};

    async function as(who, sql, params) {
      const role = who === 'server' ? 'service_role' : who ? 'authenticated' : 'anon';
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${users[who] ?? ''}', false); set role ${role};`);
      try {
        return (await db.query(sql, params)).rows;
      } finally {
        await db.exec('reset role');
      }
    }
    const rpc = async (who, call, params) => (await as(who, `select ${call} as r`, params))[0].r;
    const denied = (promise) => assert.rejects(promise, /permission denied|row-level security/);
    const event = (event_type, severity, extra = {}) => ({
      event_uid: randomUUID(), rule: 'TEST', event_type, severity, action: 'none',
      occurred_at: new Date().toISOString(), ...extra,
    });
    const ingest = (name, ...events) =>
      rpc('server', 'public.ingest_events($1, $2, $3)', [users[name], devices[name], JSON.stringify(events)]);
    const incidents = (name) => rpc(name, 'public.get_incidents()');
    const codes = (list) => list.map((i) => i.rule_code).sort();

    before(async () => {
      await db.exec(read('./stub_supabase.sql') + defaults);
      for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) {
        await db.exec(read(`../migrations/${f}`));
      }
      await db.exec(read('../seed.sql'));
      for (const name of ['ana', 'beto', 'carla']) {
        const { rows } = await db.query(
          `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
          [`${name}@example.com`, { display_name: name }],
        );
        users[name] = rows[0].id;
        devices[name] = (await as(name, `insert into public.devices (name, platform) values ('PC de ${name}','windows') returning id`))[0].id;
      }
    });

    test('sin consentimiento no se guarda nada y solo el servidor puede ingerir', async () => {
      await assert.rejects(ingest('ana', event('mass_change', 'medium')), /consent_required/);
      await denied(rpc('ana', `public.ingest_events($1, $2, '[]')`, [users.ana, devices.ana]));
      await denied(as('ana', `insert into public.security_events (user_id, device_id, event_uid, event_type, severity, rule_code, occurred_at)
        values ($1, $2, gen_random_uuid(), 'mass_change', 'low', 'x', now())`, [users.ana, devices.ana]));
      await denied(as('ana', `update public.telemetry_consents set cloud = true`));
      await denied(as(null, 'select public.get_incidents()'));
      for (const name of ['ana', 'beto', 'carla']) await rpc(name, `public.set_telemetry_consent(true, false, '2026-12')`);
    });

    test('equipo ajeno rechazado, reenvíos sin duplicar y acción anotada', async () => {
      await assert.rejects(
        rpc('server', 'public.ingest_events($1, $2, $3)', [users.ana, devices.beto, JSON.stringify([event('mass_change', 'low')])]),
        /device_not_found/,
      );
      const low = event('suspicious_process', 'low');
      assert.equal((await ingest('carla', low)).accepted, 1);
      assert.equal((await ingest('carla', { ...low, action: 'process_killed' })).accepted, 0);
      assert.equal((await as('carla', 'select action from public.security_events'))[0].action, 'process_killed');
      assert.equal((await incidents('carla')).incidents.length, 0, 'lo menor no crea incidentes');
      assert.equal((await as('ana', 'select * from public.security_events')).length, 0);
    });

    test('correlación en un equipo: enlace y luego ejecución; ransomware con persistencia', async () => {
      await ingest('ana', event('dangerous_link', 'high', { domain: 'malo.example' }));
      await ingest('ana', event('persistence_added', 'medium'));
      await ingest('ana', event('ransomware_activity', 'critical'));
      const found = await incidents('ana');
      assert.equal(found.level, 'basic');
      assert.deepEqual(codes(found.incidents), ['DANGEROUS_LINK', 'LINK_THEN_EXECUTION', 'RANSOMWARE_CHAIN', 'RANSOMWARE_ACTIVITY'].sort());
      assert.ok(found.incidents.every((i) => i.events.length === 0), 'Free no ve el detalle');
      assert.equal((await incidents('beto')).incidents.length, 0);
    });

    test('Plus ve la línea de tiempo de lo suyo y puede resolver', async () => {
      await rpc('ana', `public.redeem_activation_code('CIBRA-DEV-PLUS')`);
      const found = await incidents('ana');
      assert.equal(found.level, 'edr');
      const chain = found.incidents.find((i) => i.rule_code === 'LINK_THEN_EXECUTION');
      assert.equal(chain.events.length, 2);
      assert.equal(chain.events[0].device_name, 'PC de ana');
      assert.equal(await rpc('beto', `public.set_incident_status('${chain.id}', 'resolved')`), false);
      assert.equal(await rpc('ana', `public.set_incident_status('${chain.id}', 'resolved')`), true);
    });

    test('grupo: solo correlaciona a quien autoriza compartir', async () => {
      await rpc('ana', `public.redeem_activation_code('CIBRA-DEV-TOTAL')`);
      await rpc('ana', `public.create_group('Casa','family')`);
      const { code } = await rpc('ana', 'public.create_group_invitation()');
      await rpc('beto', `public.accept_group_invitation('${code}')`);
      await rpc('ana', `public.set_telemetry_consent(true, true, '2026-12')`);
      await ingest('ana', event('malicious_file', 'high', { sha256: HASH }));
      await ingest('beto', event('malicious_file', 'high', { sha256: HASH }));
      assert.ok(!codes((await incidents('ana')).incidents).includes('CAMPAIGN'), 'beto no ha autorizado');

      await rpc('beto', `public.set_telemetry_consent(true, true, '2026-12')`);
      await ingest('beto', event('ransomware_activity', 'critical'));
      await ingest('beto', event('malicious_file', 'high', { sha256: HASH }));
      const found = await incidents('ana');
      assert.equal(found.level, 'xdr');
      const campaign = found.incidents.find((i) => i.rule_code === 'CAMPAIGN');
      assert.deepEqual([...new Set(campaign.events.map((e) => e.member_name))].sort(), ['ana', 'beto']);
      assert.ok(codes(found.incidents).includes('GROUP_RANSOMWARE'));
      assert.ok(!codes((await incidents('beto')).incidents).includes('CAMPAIGN'), 'la consola es del titular');
      assert.equal((await as('ana', 'select * from public.security_events where user_id = $1', [users.beto])).length, 0);
      assert.equal((await as('ana', `select * from public.incidents where scope = 'group'`)).length, 0);
    });

    test('retirar el permiso oculta los datos al grupo', async () => {
      await rpc('beto', `public.set_telemetry_consent(true, false, '2026-12')`);
      const found = await incidents('ana');
      assert.ok(!found.incidents.some((i) => i.scope === 'group'));
    });

    test('ARCO y retención', async () => {
      const data = await rpc('beto', 'public.export_my_data()');
      assert.ok(data.security_events.length >= 3 && data.telemetry_consent.cloud && data.profile);
      await denied(rpc('beto', 'private.purge_old_events()'));

      await db.exec(`update public.security_events set received_at = now() - interval '91 days' where user_id = '${users.ana}';
        update public.incidents set created_at = now() - interval '2 days'; select private.purge_old_events();`);
      assert.equal((await as('ana', 'select * from public.security_events')).length, 0);
      assert.equal((await as('ana', 'select * from public.incidents')).length, 0);

      await rpc('beto', `public.delete_my_account('ELIMINAR')`);
      for (const table of ['security_events', 'telemetry_consents']) {
        assert.equal((await db.query(`select 1 from public.${table} where user_id = $1`, [users.beto])).rows.length, 0);
      }
    });
  });
}
