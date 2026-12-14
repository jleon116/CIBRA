-- Cibra · XDR: ingestión, correlación, lectura por plan y derechos ARCO.

create function private.severity_rank(p text) returns int
language sql immutable set search_path = '' as $$
  select case p when 'critical' then 4 when 'high' then 3 when 'medium' then 2 else 1 end
$$;

-- Crea o actualiza un incidente y le suma los eventos.
create function private.raise_incident(
  p_key text, p_scope text, p_user uuid, p_group uuid, p_rule text, p_severity text, p_events bigint[]
) returns void
language plpgsql set search_path = '' as $$
declare v_id uuid; v_first timestamptz; v_last timestamptz;
begin
  select min(occurred_at), max(occurred_at) into v_first, v_last
  from public.security_events where id = any (p_events);

  insert into public.incidents as i (scope, user_id, group_id, rule_code, severity, dedupe_key, first_seen, last_seen)
  values (p_scope, p_user, p_group, p_rule, p_severity, p_key, v_first, v_last)
  on conflict (dedupe_key) do update set
    first_seen = least(i.first_seen, excluded.first_seen),
    last_seen = greatest(i.last_seen, excluded.last_seen),
    severity = case when private.severity_rank(excluded.severity) > private.severity_rank(i.severity)
                    then excluded.severity else i.severity end,
    -- Una señal nueva reabre lo que se había dado por resuelto.
    status = case when i.status = 'resolved' and excluded.last_seen > i.last_seen then 'open' else i.status end
  returning i.id into v_id;

  insert into public.incident_events (incident_id, event_id)
  select v_id, unnest(p_events) on conflict do nothing;
end $$;

-- Grupo cuyo titular tiene Total y en el que la persona autorizó compartir.
create function private.shared_group_of(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select m.group_id
  from public.group_members m
  join public.groups g on g.id = m.group_id
  join public.telemetry_consents c on c.user_id = m.user_id and c.cloud and c.share_group
  join public.plans p on p.code = private.own_plan(g.owner_id)
  where m.user_id = p_user and p.shared_protection
  order by m.joined_at
  limit 1
$$;

create function private.correlate(p_event public.security_events) returns void
language plpgsql set search_path = '' as $$
declare
  e public.security_events := p_event;
  v_bucket text := to_char(date_trunc('hour', e.occurred_at at time zone 'UTC'), 'YYYYMMDDHH24');
  v_day text := to_char(e.occurred_at at time zone 'UTC', 'YYYYMMDD');
  v_group uuid;
  v_other bigint[];
  v_indicator text := coalesce(e.sha256, e.domain);
begin
  if private.severity_rank(e.severity) < 2 then
    return; -- las señales menores quedan registradas, pero no forman incidentes
  end if;

  -- 1. Una señal grave es un incidente por sí sola.
  if private.severity_rank(e.severity) >= 3 then
    perform private.raise_incident(
      format('single:%s:%s:%s', e.device_id, e.event_type, v_bucket),
      'user', e.user_id, null, upper(e.event_type), e.severity, array[e.id]);
  end if;

  -- 2. Enlace peligroso seguido (30 min) de algo que se ejecuta o se instala en el mismo equipo.
  select array_agg(x.id) into v_other from public.security_events x
  where x.device_id = e.device_id and x.id <> e.id and x.severity <> 'low'
    and case when e.event_type = 'dangerous_link'
             then x.event_type in ('suspicious_process', 'persistence_added', 'malicious_file')
                  and x.occurred_at between e.occurred_at and e.occurred_at + interval '30 minutes'
             else e.event_type in ('suspicious_process', 'persistence_added', 'malicious_file')
                  and x.event_type = 'dangerous_link'
                  and x.occurred_at between e.occurred_at - interval '30 minutes' and e.occurred_at
        end;
  if v_other is not null then
    perform private.raise_incident(
      format('chain:%s:%s', e.device_id, v_bucket),
      'user', e.user_id, null, 'LINK_THEN_EXECUTION', 'high', v_other || e.id);
  end if;

  -- 3. Cifrado masivo acompañado de un proceso sospechoso o persistencia (30 min).
  select array_agg(x.id) into v_other from public.security_events x
  where x.device_id = e.device_id and x.id <> e.id and x.severity <> 'low'
    and x.occurred_at between e.occurred_at - interval '30 minutes' and e.occurred_at + interval '30 minutes'
    and ((e.event_type in ('ransomware_activity', 'canary_modified')
          and x.event_type in ('suspicious_process', 'persistence_added'))
      or (e.event_type in ('suspicious_process', 'persistence_added')
          and x.event_type in ('ransomware_activity', 'canary_modified')));
  if v_other is not null then
    perform private.raise_incident(
      format('ransom:%s:%s', e.device_id, v_day),
      'user', e.user_id, null, 'RANSOMWARE_CHAIN', 'critical', v_other || e.id);
  end if;

  v_group := private.shared_group_of(e.user_id);
  if v_group is null then
    return;
  end if;

  -- 4. El mismo archivo o dominio en otra persona del grupo (24 h).
  if v_indicator is not null then
    select array_agg(x.id) into v_other from public.security_events x
    where x.user_id <> e.user_id and private.shared_group_of(x.user_id) = v_group
      and x.severity <> 'low' and coalesce(x.sha256, x.domain) = v_indicator
      and x.occurred_at between e.occurred_at - interval '24 hours' and e.occurred_at + interval '24 hours';
    if v_other is not null then
      perform private.raise_incident(
        format('campaign:%s:%s:%s', v_group, v_indicator, v_day),
        'group', null, v_group, 'CAMPAIGN', 'high', v_other || e.id);
    end if;
  end if;

  -- 5. Cifrado en equipos de varias personas del grupo (1 h).
  if e.event_type in ('ransomware_activity', 'canary_modified') then
    select array_agg(x.id) into v_other from public.security_events x
    where x.user_id <> e.user_id and private.shared_group_of(x.user_id) = v_group
      and x.event_type in ('ransomware_activity', 'canary_modified')
      and x.occurred_at between e.occurred_at - interval '1 hour' and e.occurred_at + interval '1 hour';
    if v_other is not null then
      perform private.raise_incident(
        format('group-ransom:%s:%s', v_group, v_day),
        'group', null, v_group, 'GROUP_RANSOMWARE', 'critical', v_other || e.id);
    end if;
  end if;
end $$;

-- Solo la llama el Worker, que ya validó la sesión y los campos.
create function private.ingest_events(p_user uuid, p_device uuid, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_event public.security_events;
  v_time timestamptz;
  v_accepted int := 0;
begin
  if not exists (select 1 from public.devices d where d.id = p_device and d.user_id = p_user) then
    raise exception 'device_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.telemetry_consents c where c.user_id = p_user and c.cloud) then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) not between 1 and 50 then
    raise exception 'invalid_events' using errcode = '22023';
  end if;
  -- Serializa por persona y limita el volumen diario.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from public.security_events s
      where s.user_id = p_user and s.received_at > now() - interval '24 hours') >= 2000 then
    raise exception 'too_many_events' using errcode = '54000';
  end if;

  for v_item in select value from jsonb_array_elements(p_events) loop
    v_time := (v_item ->> 'occurred_at')::timestamptz;
    -- Relojes mal puestos no deben falsear la línea de tiempo.
    if v_time > now() + interval '5 minutes' or v_time < now() - interval '7 days' then
      v_time := now();
    end if;
    v_event := null;
    insert into public.security_events (
      user_id, device_id, event_uid, event_type, severity, rule_code,
      sha256, domain, url_hash, location, action, occurred_at)
    values (
      p_user, p_device, (v_item ->> 'event_uid')::uuid, v_item ->> 'event_type', v_item ->> 'severity',
      v_item ->> 'rule', v_item ->> 'sha256', v_item ->> 'domain', v_item ->> 'url_hash',
      v_item ->> 'location', coalesce(v_item ->> 'action', 'none'), v_time)
    on conflict (user_id, event_uid) do nothing
    returning * into v_event;

    if v_event.id is not null then
      v_accepted := v_accepted + 1;
      perform private.correlate(v_event);
    elsif v_item ->> 'action' <> 'none' then
      -- Reenvío tras responder en el equipo: se anota la acción.
      update public.security_events set action = v_item ->> 'action'
      where user_id = p_user and event_uid = (v_item ->> 'event_uid')::uuid;
    end if;
  end loop;

  return jsonb_build_object('accepted', v_accepted);
end $$;

create function private.set_telemetry_consent(p_cloud boolean, p_share boolean, p_policy text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  insert into public.telemetry_consents (user_id, cloud, share_group, policy_version)
  values (v_uid, p_cloud, p_cloud and p_share, p_policy)
  on conflict (user_id) do update
    set cloud = excluded.cloud, share_group = excluded.share_group,
        policy_version = excluded.policy_version, updated_at = now();
end $$;

-- Línea de tiempo según el plan: basic (Free), edr (Plus) o xdr (titular Total).
create function private.get_incidents() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_ent jsonb := private.get_entitlements();
  v_level text;
  v_group uuid;
  v_list jsonb;
begin
  if (select shared_protection from public.plans where code = private.own_plan(v_uid)) then
    v_level := 'xdr';
    select id into v_group from public.groups where owner_id = v_uid;
  elsif (v_ent ->> 'extended_alerts')::boolean then
    v_level := 'edr';
  else
    v_level := 'basic';
  end if;

  select coalesce(jsonb_agg(t.item order by t.last_seen desc), '[]') into v_list from (
    select i.last_seen, jsonb_build_object(
      'id', i.id, 'scope', i.scope, 'rule_code', i.rule_code, 'severity', i.severity,
      'status', i.status, 'first_seen', i.first_seen, 'last_seen', i.last_seen,
      'events', case when v_level = 'basic' then '[]'::jsonb else coalesce(ev.events, '[]') end) as item
    from public.incidents i
    cross join lateral (
      select jsonb_agg(jsonb_build_object(
               'rule', s.rule_code, 'severity', s.severity, 'occurred_at', s.occurred_at,
               'action', s.action, 'domain', s.domain, 'sha256', s.sha256, 'location', s.location,
               'device_name', d.name,
               'member_name', case when i.scope = 'group' then p.display_name end
             ) order by s.occurred_at) as events,
             count(distinct s.user_id) as people
      from (
        select s.* from public.incident_events ie
        join public.security_events s on s.id = ie.event_id
        where ie.incident_id = i.id
          -- En el grupo solo aparece quien hoy sigue autorizando compartir.
          and (i.scope = 'user' or private.shared_group_of(s.user_id) = i.group_id)
        order by s.occurred_at desc limit 20
      ) s
      join public.devices d on d.id = s.device_id
      join public.profiles p on p.id = s.user_id
    ) ev
    where (i.scope = 'user' and i.user_id = v_uid)
       or (i.scope = 'group' and i.group_id = v_group and ev.people >= 2)
    order by i.last_seen desc
    limit case when v_level = 'basic' then 10 else 50 end
  ) t;

  return jsonb_build_object('level', v_level, 'incidents', v_list);
end $$;

create function private.set_incident_status(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  update public.incidents i set status = p_status
  where i.id = p_id
    and (i.user_id = v_uid
         or (i.group_id is not null and private.is_group_owner(i.group_id)
             and (select shared_protection from public.plans where code = private.own_plan(v_uid))));
  return found;
end $$;

-- Retención: los eventos se borran a los 90 días y con ellos los incidentes vacíos.
create function private.purge_old_events() returns void
language sql security definer set search_path = '' as $$
  delete from public.security_events where received_at < now() - interval '90 days';
  delete from public.incidents i
  where i.created_at < now() - interval '1 day'
    and not exists (select 1 from public.incident_events ie where ie.incident_id = i.id);
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('cibra-retencion-eventos', '30 8 * * *', 'select private.purge_old_events()');
  end if;
end $$;

-- ───────────── Derecho de acceso: la exportación incluye lo nuevo ─────────────
alter function private.export_data() rename to export_data_base;
revoke all on function private.export_data_base() from authenticated;

create function private.export_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  return private.export_data_base() || jsonb_build_object(
    'telemetry_consent', (select to_jsonb(t) from public.telemetry_consents t where t.user_id = v_uid),
    'security_events', (select coalesce(jsonb_agg(to_jsonb(t) order by t.occurred_at), '[]')
                        from public.security_events t where t.user_id = v_uid),
    'incidents', (select coalesce(jsonb_agg(to_jsonb(t) order by t.first_seen), '[]')
                  from public.incidents t where t.user_id = v_uid)
  );
end $$;

-- ───────────── API pública ─────────────
create function public.ingest_events(p_user uuid, p_device uuid, p_events jsonb) returns jsonb
language sql set search_path = '' as $$ select private.ingest_events(p_user, p_device, p_events) $$;

create function public.set_telemetry_consent(p_cloud boolean, p_share boolean, p_policy text) returns void
language sql set search_path = '' as $$ select private.set_telemetry_consent(p_cloud, p_share, p_policy) $$;

create function public.get_incidents() returns jsonb
language sql stable set search_path = '' as $$ select private.get_incidents() $$;

create function public.set_incident_status(p_id uuid, p_status text) returns boolean
language sql set search_path = '' as $$ select private.set_incident_status(p_id, p_status) $$;

revoke all on function
  private.severity_rank(text), private.raise_incident(text, text, uuid, uuid, text, text, bigint[]),
  private.shared_group_of(uuid), private.correlate(public.security_events),
  private.ingest_events(uuid, uuid, jsonb), private.set_telemetry_consent(boolean, boolean, text),
  private.get_incidents(), private.set_incident_status(uuid, text), private.purge_old_events(),
  private.export_data()
  from public, anon, authenticated;
revoke all on function
  public.ingest_events(uuid, uuid, jsonb), public.set_telemetry_consent(boolean, boolean, text),
  public.get_incidents(), public.set_incident_status(uuid, text)
  from public, anon, authenticated;

grant execute on function
  private.set_telemetry_consent(boolean, boolean, text), private.get_incidents(),
  private.set_incident_status(uuid, text), private.export_data()
  to authenticated;
grant execute on function
  public.set_telemetry_consent(boolean, boolean, text), public.get_incidents(),
  public.set_incident_status(uuid, text)
  to authenticated;

-- La ingestión queda reservada al servidor.
grant usage on schema private to service_role;
grant execute on function private.ingest_events(uuid, uuid, jsonb) to service_role;
grant execute on function public.ingest_events(uuid, uuid, jsonb) to service_role;
