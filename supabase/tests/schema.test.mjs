import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Proyectos antiguos otorgaban todo por defecto; los nuevos, nada. Se prueban ambos.
const legacyGrants = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

for (const [mode, defaults] of [['permisos explícitos', ''], ['permisos heredados', legacyGrants]]) {
  describe(mode, () => {
    const db = new PGlite();
    const users = {};

    async function as(user, sql, params) {
      await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ? users[user] : ''}', false);
        set role ${user ? 'authenticated' : 'anon'};`);
      try {
        return (await db.query(sql, params)).rows;
      } finally {
        await db.exec('reset role');
      }
    }
    const rpc = async (user, call) => (await as(user, `select ${call} as r`))[0].r;
    const denied = (promise) => assert.rejects(promise, /permission denied|row-level security|foreign key/);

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
      }
    });

    test('anónimo solo lee catálogos', async () => {
      assert.equal((await as(null, 'select * from public.plans')).length, 3);
      await denied(as(null, 'select * from public.profiles'));
      await denied(as(null, 'select * from public.threats'));
      await denied(as(null, 'select public.get_my_entitlements()'));
    });

    test('nadie lee respuestas, códigos ni amenazas, ni se regala un plan', async () => {
      await denied(as('ana', 'select * from private.challenge_answers'));
      await denied(as('ana', 'select * from private.activation_codes'));
      await denied(as('ana', 'select * from public.threats'));
      await denied(as('ana', `select private.create_activation_code('AAAAAAAAAAAAAAA','total')`));
      await denied(as('ana', 'select private.own_plan($1)', [users.beto]));
      await denied(as('ana', `insert into public.entitlements (user_id, source, plan_code) values ($1,'manual','total')`, [users.ana]));
      await denied(as('ana', `update public.plans set price_cop_monthly = 0`));
    });

    test('cada usuario ve solo lo suyo y no usa equipos ajenos', async () => {
      const [dev] = await as('ana', `insert into public.devices (name, platform) values ('PC de Ana','windows') returning id`);
      assert.equal((await as('beto', 'select * from public.devices')).length, 0);
      assert.equal((await as('beto', 'select * from public.profiles')).length, 1);
      await as('beto', `update public.devices set name = 'x'`);
      assert.equal((await as('ana', 'select name from public.devices'))[0].name, 'PC de Ana');
      const scan = `insert into public.scan_events (device_id, scan_type, files_scanned, threats_found, duration_ms) values ($1,'file',1,0,5)`;
      await as('ana', scan, [dev.id]);
      await denied(as('beto', scan, [dev.id]));
      await denied(as('ana', `insert into public.devices (user_id, name, platform) values ($1,'x','windows')`, [users.beto]));
    });

    test('códigos: alternan el plan y bloquean fuerza bruta', async () => {
      for (const plan of ['total', 'free', 'plus', 'total']) {
        const r = await rpc('ana', `public.redeem_activation_code(' cibra-dev-${plan} ')`);
        assert.equal(r.entitlements.plan, plan);
      }
      for (let i = 0; i < 5; i++) {
        assert.equal((await rpc('carla', `public.redeem_activation_code('mal')`)).error, 'invalid_code');
      }
      assert.equal((await rpc('carla', `public.redeem_activation_code('CIBRA-DEV-PLUS')`)).error, 'too_many_attempts');
    });

    test('grupo: solo Total; el titular ve estado, no historial', async () => {
      await assert.rejects(rpc('beto', `public.create_group('Casa','family')`), /plan_total_required/);
      await rpc('ana', `public.create_group('Casa','family')`);
      const { code } = await rpc('ana', 'public.create_group_invitation()');
      assert.equal((await rpc('beto', `public.accept_group_invitation('${code}')`)).ok, true);
      assert.equal((await rpc('beto', 'public.get_my_entitlements()')).via_group, true);
      await as('beto', `insert into public.devices (name, platform) values ('PC de Beto','windows')`);
      const status = await as('ana', 'select * from public.get_group_status()');
      assert.deepEqual(status.map((s) => s.display_name).sort(), ['ana', 'beto']);
      assert.equal((await as('ana', 'select * from public.scan_events where user_id = $1', [users.beto])).length, 0);
      await denied(as('ana', 'select code_hash from public.group_invitations'));
      await as('beto', 'delete from public.group_members where user_id = $1', [users.beto]);
      assert.equal((await rpc('beto', 'public.get_my_entitlements()')).plan, 'free');
    });

    test('trivia: valida en servidor y entrega beneficio', async () => {
      assert.equal((await rpc('beto', 'public.submit_challenge_answer(1::smallint, 0::smallint)')).correct, false);
      let last;
      for (const [id, option] of [[1, 1], [2, 2], [3, 1]]) {
        last = await rpc('beto', `public.submit_challenge_answer(${id}::smallint, ${option}::smallint)`);
      }
      assert.deepEqual(last.new_rewards, ['escudo_basico']);
      assert.equal((await rpc('beto', 'public.get_my_entitlements()')).shows_ads, false);
    });

    test('ARCO: exportar, rectificar y eliminar la cuenta', async () => {
      await as('ana', `update public.profiles set display_name = 'Ana María'`);
      await as('ana', `insert into public.consents (policy_version) values ('1.0')`);
      const data = await rpc('ana', 'public.export_my_data()');
      assert.equal(data.account.email, 'ana@example.com');
      assert.equal(data.profile.display_name, 'Ana María');
      assert.equal(data.devices.length, 1);
      await assert.rejects(rpc('ana', `public.delete_my_account('no')`), /confirmation_required/);
      await rpc('ana', `public.delete_my_account('ELIMINAR')`);
      for (const table of ['profiles', 'devices', 'scan_events', 'consents', 'entitlements', 'data_requests']) {
        const col = table === 'profiles' ? 'id' : 'user_id';
        const { rows } = await db.query(`select 1 from public.${table} where ${col} = $1`, [users.ana]);
        assert.equal(rows.length, 0, table);
      }
      assert.equal((await db.query('select * from public.groups')).rows.length, 0);
    });

    test('RLS activo en todas las tablas', async () => {
      const { rows } = await db.query(`select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('public','private') and c.relkind = 'r' and not c.relrowsecurity`);
      assert.deepEqual(rows, []);
    });
  });
}
