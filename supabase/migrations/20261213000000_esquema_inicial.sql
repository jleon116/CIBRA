-- Cibra · Esquema inicial
--
-- Reglas de seguridad:
--   1. RLS activo en todas las tablas.
--   2. Permisos explícitos (GRANT): nada se expone a la API por defecto.
--   3. La lógica con privilegios vive en el esquema `private` (no expuesto);
--      `public` solo tiene funciones SECURITY INVOKER que la llaman.
--   4. No se guardan nombres ni rutas de archivos, ni URLs completas.

create schema if not exists private;
revoke all on schema private from public;

-- ───────────────────────── Catálogo de planes ─────────────────────────
create table public.plans (
  code text primary key check (code in ('free', 'plus', 'total')),
  name text not null,
  rank smallint not null unique,
  price_cop_monthly integer not null check (price_cop_monthly >= 0),
  shows_ads boolean not null,
  priority_checks boolean not null,
  extended_alerts boolean not null,
  shared_protection boolean not null,
  max_group_members smallint not null default 0 check (max_group_members >= 0),
  -- Plan que heredan los invitados al grupo del titular.
  group_member_plan text references public.plans (code)
);

-- ───────────────────────── Cuentas ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un derecho de plan por origen; el plan efectivo es el de mayor rango vigente.
create table public.entitlements (
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('activation_code', 'purchase', 'manual')),
  plan_code text not null references public.plans (code),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (user_id, source)
);
create index entitlements_plan_code_idx on public.entitlements (plan_code);

-- ───────────────────────── Equipos y actividad ─────────────────────────
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  platform text not null check (platform in ('windows', 'macos', 'linux', 'android', 'ios')),
  app_version text not null default '' check (char_length(app_version) <= 32),
  protection_status text not null default 'unknown'
    check (protection_status in ('protected', 'attention', 'at_risk', 'unknown')),
  last_scan_at timestamptz,
  threats_found_last_scan integer not null default 0 check (threats_found_last_scan >= 0),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id) -- destino de las FK que impiden usar equipos ajenos
);
create index devices_user_id_idx on public.devices (user_id);

create table public.scan_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  device_id uuid not null,
  scan_type text not null check (scan_type in ('file', 'folder')),
  files_scanned integer not null check (files_scanned >= 0),
  threats_found integer not null check (threats_found >= 0),
  duration_ms integer not null check (duration_ms >= 0),
  created_at timestamptz not null default now(),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);
create index scan_events_user_created_idx on public.scan_events (user_id, created_at desc);
create index scan_events_device_idx on public.scan_events (device_id, user_id);

create table public.detections (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  device_id uuid,
  kind text not null check (kind in ('file', 'url')),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  url_hash text check (url_hash ~ '^[0-9a-f]{64}$'),
  domain text check (char_length(domain) <= 253),
  verdict text not null check (verdict in ('suspicious', 'malicious')),
  rule_code text not null check (char_length(rule_code) <= 64),
  created_at timestamptz not null default now(),
  check ((kind = 'file' and sha256 is not null and url_hash is null and domain is null)
      or (kind = 'url' and url_hash is not null and sha256 is null)),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);
create index detections_user_created_idx on public.detections (user_id, created_at desc);
create index detections_device_idx on public.detections (device_id, user_id);

-- Alertas ampliadas (Plus/Total). Las crea el servidor.
create table public.alerts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  severity text not null check (severity in ('info', 'warning', 'critical')),
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index alerts_user_created_idx on public.alerts (user_id, created_at desc);

-- ───────────────────────── Inteligencia de amenazas ─────────────────────────
create table public.threats (
  id bigint generated always as identity primary key,
  -- domain: dominio en minúscula · url: SHA-256 de la URL anonimizada · sha256: hash de archivo
  kind text not null check (kind in ('domain', 'url', 'sha256')),
  value text not null check (value = lower(value)),
  name text not null,
  category text not null check (category in ('phishing', 'malware', 'test')),
  brand text,
  severity text not null default 'high' check (severity in ('low', 'medium', 'high')),
  source text not null default 'cibra',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (kind, value)
);

create table public.official_domains (
  domain text primary key check (domain = lower(domain)),
  brand text not null
);

-- ───────────────────────── Grupos (plan Total) ─────────────────────────
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('family', 'business')),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_id_idx on public.group_members (user_id);

create table public.group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index group_invitations_group_id_idx on public.group_invitations (group_id);

-- ───────────────────────── Educación digital ─────────────────────────
create table public.education_challenges (
  id smallint primary key,
  question text not null,
  options text[] not null check (cardinality(options) between 2 and 5),
  active boolean not null default true
);

-- Las respuestas nunca se exponen al cliente.
create table private.challenge_answers (
  challenge_id smallint primary key references public.education_challenges (id) on delete cascade,
  correct_option smallint not null check (correct_option >= 0),
  explanation text not null
);

create table public.education_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  challenge_id smallint not null references public.education_challenges (id) on delete cascade,
  solved_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);
create index education_progress_challenge_idx on public.education_progress (challenge_id);

create table public.rewards (
  code text primary key,
  title text not null,
  description text not null,
  required_solved smallint not null check (required_solved > 0),
  ad_free_days smallint not null default 0 check (ad_free_days >= 0)
);

create table public.user_rewards (
  user_id uuid not null references auth.users (id) on delete cascade,
  reward_code text not null references public.rewards (code) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (user_id, reward_code)
);
create index user_rewards_reward_idx on public.user_rewards (reward_code);

-- ───────────────────────── Habeas Data (Ley 1581) ─────────────────────────
create table public.consents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  policy_version text not null check (char_length(policy_version) <= 20),
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, policy_version)
);

-- Solicitudes ARCO (acceso, rectificación, cancelación, oposición).
create table public.data_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  request_type text not null check (request_type in ('access', 'rectification', 'cancellation', 'opposition')),
  detail text not null default '' check (char_length(detail) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  created_at timestamptz not null default now()
);
create index data_requests_user_idx on public.data_requests (user_id);

-- Constancia de eliminaciones, sin datos personales.
create table private.deletion_log (
  id bigint generated always as identity primary key,
  deleted_at timestamptz not null default now()
);

-- ───────────────────────── Códigos de activación ─────────────────────────
create table private.activation_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique, -- nunca se guarda el código en claro
  plan_code text not null references public.plans (code),
  max_redemptions integer not null check (max_redemptions > 0),
  duration_days integer not null check (duration_days > 0),
  valid_until timestamptz not null,
  created_at timestamptz not null default now()
);

create table private.code_redemptions (
  code_id uuid not null references private.activation_codes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (code_id, user_id)
);
create index code_redemptions_user_idx on private.code_redemptions (user_id);

-- Intentos fallidos, para frenar fuerza bruta.
create table private.failed_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index failed_attempts_user_idx on private.failed_attempts (user_id, attempted_at);

-- ═════════════════════════ Funciones ═════════════════════════

create function private.hash_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(trim(p_code)), 'UTF8')), 'hex')
$$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return v_uid;
end $$;

create function private.too_many_attempts(p_user uuid) returns boolean
language sql volatile set search_path = '' as $$
  select count(*) >= 5 from private.failed_attempts
  where user_id = p_user and attempted_at > now() - interval '15 minutes'
$$;

-- Plan por derechos propios (sin contar grupos).
create function private.own_plan(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select e.plan_code
    from public.entitlements e join public.plans p on p.code = e.plan_code
    where e.user_id = p_user and e.starts_at <= now()
      and (e.expires_at is null or e.expires_at > now())
    order by p.rank desc limit 1
  ), 'free')
$$;

-- Ayudantes de RLS (SECURITY DEFINER para evitar recursión entre políticas).
create function private.is_group_owner(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groups g where g.id = p_group and g.owner_id = auth.uid())
$$;

create function private.is_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = auth.uid())
$$;

create function private.get_entitlements() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_own public.plans;
  v_inherited public.plans;
  v_plan public.plans;
  v_via_group boolean := false;
  v_expires timestamptz;
  v_ad_free timestamptz;
  v_rewards text[];
begin
  select * into v_own from public.plans where code = private.own_plan(v_uid);
  v_plan := v_own;

  select mp.* into v_inherited
  from public.group_members m
  join public.groups g on g.id = m.group_id
  join public.plans op on op.code = private.own_plan(g.owner_id)
  join public.plans mp on mp.code = op.group_member_plan
  where m.user_id = v_uid and m.role = 'member' and op.shared_protection
  order by mp.rank desc limit 1;

  if v_inherited.code is not null and v_inherited.rank > v_own.rank then
    v_plan := v_inherited;
    v_via_group := true;
  else
    select e.expires_at into v_expires from public.entitlements e
    where e.user_id = v_uid and e.plan_code = v_own.code
      and (e.expires_at is null or e.expires_at > now())
    order by e.expires_at desc nulls first limit 1;
  end if;

  select coalesce(array_agg(u.reward_code order by u.reward_code), '{}'),
         max(u.granted_at + make_interval(days => r.ad_free_days)) filter (where r.ad_free_days > 0)
    into v_rewards, v_ad_free
  from public.user_rewards u join public.rewards r on r.code = u.reward_code
  where u.user_id = v_uid;

  if v_ad_free <= now() then v_ad_free := null; end if;

  return jsonb_build_object(
    'plan', v_plan.code,
    'shows_ads', v_plan.shows_ads and v_ad_free is null,
    'priority_checks', v_plan.priority_checks,
    'extended_alerts', v_plan.extended_alerts,
    'shared_protection', v_plan.shared_protection,
    'via_group', v_via_group,
    'plan_expires_at', v_expires,
    'ad_free_until', v_ad_free,
    'rewards', to_jsonb(v_rewards)
  );
end $$;

create function private.redeem_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_code private.activation_codes;
  v_already boolean;
begin
  -- Se devuelve {ok:false} en vez de lanzar error para que el intento quede registrado.
  if private.too_many_attempts(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  end if;

  select * into v_code from private.activation_codes
  where code_hash = private.hash_code(p_code) and valid_until > now()
  for update;

  if not found then
    insert into private.failed_attempts (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  select exists (select 1 from private.code_redemptions where code_id = v_code.id and user_id = v_uid)
    into v_already;

  if not v_already then
    if (select count(*) from private.code_redemptions where code_id = v_code.id) >= v_code.max_redemptions then
      return jsonb_build_object('ok', false, 'error', 'code_exhausted');
    end if;
    insert into private.code_redemptions (code_id, user_id) values (v_code.id, v_uid);
  end if;

  -- Reemplaza el código anterior: permite alternar Free / Plus / Total.
  insert into public.entitlements (user_id, source, plan_code, starts_at, expires_at)
  values (v_uid, 'activation_code', v_code.plan_code, now(), now() + make_interval(days => v_code.duration_days))
  on conflict (user_id, source) do update
    set plan_code = excluded.plan_code, starts_at = excluded.starts_at, expires_at = excluded.expires_at;

  return jsonb_build_object('ok', true, 'entitlements', private.get_entitlements());
end $$;

-- Solo para el administrador (editor SQL del panel). No la puede llamar la app.
create function private.create_activation_code(
  p_code text, p_plan text, p_max_redemptions integer default 50,
  p_valid_days integer default 90, p_duration_days integer default 30
) returns void
language plpgsql set search_path = '' as $$
begin
  if char_length(trim(p_code)) < 12 then
    raise exception 'El código debe tener al menos 12 caracteres';
  end if;
  insert into private.activation_codes (code_hash, plan_code, max_redemptions, duration_days, valid_until)
  values (private.hash_code(p_code), p_plan, p_max_redemptions, p_duration_days,
          now() + make_interval(days => p_valid_days));
end $$;

create function private.submit_answer(p_challenge_id smallint, p_option smallint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_answer private.challenge_answers;
  v_new text[];
begin
  select a.* into v_answer
  from private.challenge_answers a join public.education_challenges c on c.id = a.challenge_id
  where a.challenge_id = p_challenge_id and c.active;

  if not found then
    raise exception 'challenge_not_found' using errcode = 'P0002';
  end if;

  if p_option is distinct from v_answer.correct_option then
    return jsonb_build_object('correct', false, 'new_rewards', '[]'::jsonb);
  end if;

  insert into public.education_progress (user_id, challenge_id)
  values (v_uid, p_challenge_id) on conflict do nothing;

  with granted as (
    insert into public.user_rewards (user_id, reward_code)
    select v_uid, r.code from public.rewards r
    where r.required_solved <= (select count(*) from public.education_progress where user_id = v_uid)
    on conflict do nothing
    returning reward_code
  )
  select coalesce(array_agg(reward_code), '{}') into v_new from granted;

  return jsonb_build_object('correct', true, 'explanation', v_answer.explanation, 'new_rewards', to_jsonb(v_new));
end $$;

create function private.create_group(p_name text, p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_group uuid;
begin
  if not (select shared_protection from public.plans where code = private.own_plan(v_uid)) then
    raise exception 'plan_total_required' using errcode = '42501';
  end if;
  insert into public.groups (owner_id, name, kind) values (v_uid, trim(p_name), p_kind)
  returning id into v_group;
  insert into public.group_members (group_id, user_id, role) values (v_group, v_uid, 'owner');
  return v_group;
end $$;

create function private.create_invitation() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_group uuid;
  v_code text := 'CIBRA-INV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_expires timestamptz := now() + interval '48 hours';
begin
  select id into v_group from public.groups where owner_id = v_uid;
  if v_group is null then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;
  if not (select shared_protection from public.plans where code = private.own_plan(v_uid)) then
    raise exception 'plan_total_required' using errcode = '42501';
  end if;
  insert into public.group_invitations (group_id, code_hash, expires_at)
  values (v_group, private.hash_code(v_code), v_expires);
  return jsonb_build_object('code', v_code, 'expires_at', v_expires);
end $$;

create function private.accept_invitation(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_inv public.group_invitations;
  v_owner uuid;
  v_max smallint;
begin
  if private.too_many_attempts(v_uid) then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  end if;

  select * into v_inv from public.group_invitations
  where code_hash = private.hash_code(p_code) and used_at is null and expires_at > now()
  for update;

  if not found then
    insert into private.failed_attempts (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'invalid_code');
  end if;

  -- El bloqueo del grupo evita superar el cupo con aceptaciones simultáneas.
  select owner_id into v_owner from public.groups where id = v_inv.group_id for update;
  select max_group_members into v_max from public.plans where code = private.own_plan(v_owner);

  if exists (select 1 from public.group_members where group_id = v_inv.group_id and user_id = v_uid) then
    return jsonb_build_object('ok', false, 'error', 'already_member');
  end if;
  if (select count(*) from public.group_members where group_id = v_inv.group_id) >= v_max then
    return jsonb_build_object('ok', false, 'error', 'group_full');
  end if;

  insert into public.group_members (group_id, user_id, role) values (v_inv.group_id, v_uid, 'member');
  update public.group_invitations set used_at = now() where id = v_inv.id;
  return jsonb_build_object('ok', true, 'group_id', v_inv.group_id);
end $$;

-- El titular ve el ESTADO de los equipos de su grupo, no su historial ni sus detecciones.
create function private.group_status()
returns table (
  group_id uuid, user_id uuid, display_name text, role text,
  device_id uuid, device_name text, platform text, protection_status text,
  last_scan_at timestamptz, last_seen_at timestamptz, threats_found_last_scan integer
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_uid uuid := private.require_user();
begin
  if not (select shared_protection from public.plans where code = private.own_plan(v_uid)) then
    raise exception 'plan_total_required' using errcode = '42501';
  end if;
  return query
    select g.id, m.user_id, p.display_name, m.role,
           d.id, d.name, d.platform, d.protection_status,
           d.last_scan_at, d.last_seen_at, d.threats_found_last_scan
    from public.groups g
    join public.group_members m on m.group_id = g.id
    join public.profiles p on p.id = m.user_id
    left join public.devices d on d.user_id = m.user_id
    where g.owner_id = v_uid
    order by m.joined_at, d.created_at;
end $$;

-- Derecho de acceso: todo lo que Cibra guarda sobre el usuario.
create function private.export_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  insert into public.data_requests (user_id, request_type, status) values (v_uid, 'access', 'resolved');
  return jsonb_build_object(
    'generated_at', now(),
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at)
                from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(t) from public.profiles t where t.id = v_uid),
    'entitlements', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.entitlements t where t.user_id = v_uid),
    'code_redemptions', (select coalesce(jsonb_agg(jsonb_build_object('redeemed_at', t.redeemed_at)), '[]')
                         from private.code_redemptions t where t.user_id = v_uid),
    'failed_attempts', (select coalesce(jsonb_agg(t.attempted_at), '[]') from private.failed_attempts t where t.user_id = v_uid),
    'devices', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.devices t where t.user_id = v_uid),
    'scan_events', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.scan_events t where t.user_id = v_uid),
    'detections', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.detections t where t.user_id = v_uid),
    'alerts', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.alerts t where t.user_id = v_uid),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('name', g.name, 'kind', g.kind, 'role', m.role, 'joined_at', m.joined_at)), '[]')
               from public.group_members m join public.groups g on g.id = m.group_id where m.user_id = v_uid),
    'education_progress', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.education_progress t where t.user_id = v_uid),
    'rewards', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.user_rewards t where t.user_id = v_uid),
    'consents', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.consents t where t.user_id = v_uid),
    'data_requests', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.data_requests t where t.user_id = v_uid)
  );
end $$;

-- Derecho de cancelación: borra la cuenta y, en cascada, todos sus registros.
create function private.delete_account(p_confirmation text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  if p_confirmation is distinct from 'ELIMINAR' then
    raise exception 'confirmation_required' using errcode = '22023';
  end if;
  delete from auth.users where id = v_uid;
  insert into private.deletion_log default values;
end $$;

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.handle_new_user();

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
for each row execute function private.touch_updated_at();
create trigger devices_touch before update on public.devices
for each row execute function private.touch_updated_at();

-- ───────────── API pública (RPC): envoltorios sin privilegios ─────────────
create function public.get_my_entitlements() returns jsonb
language sql stable set search_path = '' as $$ select private.get_entitlements() $$;

create function public.redeem_activation_code(p_code text) returns jsonb
language sql set search_path = '' as $$ select private.redeem_code(p_code) $$;

create function public.submit_challenge_answer(p_challenge_id smallint, p_option smallint) returns jsonb
language sql set search_path = '' as $$ select private.submit_answer(p_challenge_id, p_option) $$;

create function public.create_group(p_name text, p_kind text) returns uuid
language sql set search_path = '' as $$ select private.create_group(p_name, p_kind) $$;

create function public.create_group_invitation() returns jsonb
language sql set search_path = '' as $$ select private.create_invitation() $$;

create function public.accept_group_invitation(p_code text) returns jsonb
language sql set search_path = '' as $$ select private.accept_invitation(p_code) $$;

create function public.get_group_status()
returns table (
  group_id uuid, user_id uuid, display_name text, role text,
  device_id uuid, device_name text, platform text, protection_status text,
  last_scan_at timestamptz, last_seen_at timestamptz, threats_found_last_scan integer
)
language sql stable set search_path = '' as $$ select * from private.group_status() $$;

create function public.export_my_data() returns jsonb
language sql set search_path = '' as $$ select private.export_data() $$;

create function public.delete_my_account(p_confirmation text) returns void
language sql set search_path = '' as $$ select private.delete_account(p_confirmation) $$;

-- ═════════════════════════ Row Level Security ═════════════════════════
alter table public.plans enable row level security;
alter table public.profiles enable row level security;
alter table public.entitlements enable row level security;
alter table public.devices enable row level security;
alter table public.scan_events enable row level security;
alter table public.detections enable row level security;
alter table public.alerts enable row level security;
alter table public.threats enable row level security; -- sin políticas: solo service_role
alter table public.official_domains enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invitations enable row level security;
alter table public.education_challenges enable row level security;
alter table public.education_progress enable row level security;
alter table public.rewards enable row level security;
alter table public.user_rewards enable row level security;
alter table public.consents enable row level security;
alter table public.data_requests enable row level security;
alter table private.challenge_answers enable row level security;
alter table private.activation_codes enable row level security;
alter table private.code_redemptions enable row level security;
alter table private.failed_attempts enable row level security;
alter table private.deletion_log enable row level security;

create policy plans_read on public.plans for select to anon, authenticated using (true);
create policy official_domains_read on public.official_domains for select to anon, authenticated using (true);
create policy challenges_read on public.education_challenges for select to anon, authenticated using (active);
create policy rewards_read on public.rewards for select to anon, authenticated using (true);

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy entitlements_select on public.entitlements for select to authenticated
  using (user_id = (select auth.uid()));

create policy devices_select on public.devices for select to authenticated
  using (user_id = (select auth.uid()));
create policy devices_insert on public.devices for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy devices_update on public.devices for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy devices_delete on public.devices for delete to authenticated
  using (user_id = (select auth.uid()));

create policy scan_events_select on public.scan_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy scan_events_insert on public.scan_events for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy detections_select on public.detections for select to authenticated
  using (user_id = (select auth.uid()));
create policy detections_insert on public.detections for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy alerts_select on public.alerts for select to authenticated
  using (user_id = (select auth.uid()));
create policy alerts_update on public.alerts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy groups_select on public.groups for select to authenticated
  using (owner_id = (select auth.uid()) or private.is_group_member(id));
create policy groups_delete on public.groups for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy group_members_select on public.group_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_group_owner(group_id));
-- Un miembro puede salirse; el titular puede expulsar. El titular no se borra a sí mismo.
create policy group_members_delete on public.group_members for delete to authenticated
  using (role = 'member' and (user_id = (select auth.uid()) or private.is_group_owner(group_id)));

create policy group_invitations_select on public.group_invitations for select to authenticated
  using (private.is_group_owner(group_id));
create policy group_invitations_delete on public.group_invitations for delete to authenticated
  using (private.is_group_owner(group_id));

create policy education_progress_select on public.education_progress for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_rewards_select on public.user_rewards for select to authenticated
  using (user_id = (select auth.uid()));

create policy consents_select on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy consents_insert on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy consents_update on public.consents for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy data_requests_select on public.data_requests for select to authenticated
  using (user_id = (select auth.uid()));
create policy data_requests_insert on public.data_requests for insert to authenticated
  with check (user_id = (select auth.uid()));

-- ═════════════════════════ Permisos ═════════════════════════
-- Primero se quita todo (algunos proyectos aún otorgan permisos por defecto).
revoke all on
  public.plans, public.profiles, public.entitlements, public.devices, public.scan_events,
  public.detections, public.alerts, public.threats, public.official_domains, public.groups,
  public.group_members, public.group_invitations, public.education_challenges,
  public.education_progress, public.rewards, public.user_rewards, public.consents, public.data_requests
from anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
  public.get_my_entitlements(), public.redeem_activation_code(text),
  public.submit_challenge_answer(smallint, smallint), public.create_group(text, text),
  public.create_group_invitation(), public.accept_group_invitation(text),
  public.get_group_status(), public.export_my_data(), public.delete_my_account(text)
from public, anon, authenticated;

grant select on public.plans, public.official_domains, public.education_challenges, public.rewards
  to anon, authenticated;

grant select on public.profiles, public.entitlements, public.devices, public.scan_events,
  public.detections, public.alerts, public.groups, public.group_members,
  public.education_progress, public.user_rewards, public.consents, public.data_requests
  to authenticated;
grant select (id, group_id, expires_at, used_at, created_at) on public.group_invitations to authenticated;

grant update (display_name) on public.profiles to authenticated;
grant insert (id, name, platform, app_version, protection_status, last_scan_at, threats_found_last_scan, last_seen_at)
  on public.devices to authenticated;
grant update (name, app_version, protection_status, last_scan_at, threats_found_last_scan, last_seen_at)
  on public.devices to authenticated;
grant delete on public.devices, public.groups, public.group_members, public.group_invitations to authenticated;
grant insert (device_id, scan_type, files_scanned, threats_found, duration_ms) on public.scan_events to authenticated;
grant insert (device_id, kind, sha256, url_hash, domain, verdict, rule_code) on public.detections to authenticated;
grant update (read_at) on public.alerts to authenticated;
grant insert (policy_version) on public.consents to authenticated;
grant update (revoked_at) on public.consents to authenticated;
grant insert (request_type, detail) on public.data_requests to authenticated;

-- private: solo lo necesario para los envoltorios y las políticas.
grant usage on schema private to authenticated;
grant execute on function
  private.get_entitlements(), private.redeem_code(text), private.submit_answer(smallint, smallint),
  private.create_group(text, text), private.create_invitation(), private.accept_invitation(text),
  private.group_status(), private.export_data(), private.delete_account(text),
  private.is_group_owner(uuid), private.is_group_member(uuid)
  to authenticated;

grant execute on function
  public.get_my_entitlements(), public.redeem_activation_code(text),
  public.submit_challenge_answer(smallint, smallint), public.create_group(text, text),
  public.create_group_invitation(), public.accept_group_invitation(text),
  public.get_group_status(), public.export_my_data(), public.delete_my_account(text)
  to authenticated;

-- El Worker usa la llave secreta (rol service_role).
grant select, insert, update, delete on
  public.plans, public.profiles, public.entitlements, public.devices, public.scan_events,
  public.detections, public.alerts, public.threats, public.official_domains, public.groups,
  public.group_members, public.group_invitations, public.education_challenges,
  public.education_progress, public.rewards, public.user_rewards, public.consents, public.data_requests
  to service_role;
