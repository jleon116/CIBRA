-- Cibra · XDR: eventos de seguridad, incidentes y consentimiento.
-- Los eventos solo los escribe el servidor (rol service_role); las personas solo leen lo suyo.

-- Autorización para subir eventos y, aparte, para compartirlos con el grupo (Ley 1581).
create table public.telemetry_consents (
  user_id uuid primary key references auth.users (id) on delete cascade,
  cloud boolean not null default false,
  share_group boolean not null default false,
  policy_version text not null check (char_length(policy_version) <= 20),
  updated_at timestamptz not null default now(),
  check (cloud or not share_group)
);

create table public.security_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id uuid not null,
  event_uid uuid not null,
  event_type text not null check (event_type in (
    'ransomware_activity', 'canary_modified', 'mass_change', 'suspicious_process',
    'persistence_added', 'malicious_file', 'dangerous_link')),
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  rule_code text not null check (char_length(rule_code) <= 40),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  domain text check (char_length(domain) <= 253),
  url_hash text check (url_hash ~ '^[0-9a-f]{64}$'),
  location text check (location in ('temp', 'downloads', 'documents', 'appdata', 'startup', 'program_files', 'system', 'other')),
  action text not null default 'none' check (action in ('none', 'process_killed', 'file_quarantined')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (user_id, event_uid),
  foreign key (device_id, user_id) references public.devices (id, user_id) on delete cascade
);
create index security_events_user_time_idx on public.security_events (user_id, occurred_at desc);
create index security_events_device_time_idx on public.security_events (device_id, user_id, occurred_at desc);
create index security_events_sha_idx on public.security_events (sha256, occurred_at) where sha256 is not null;
create index security_events_domain_idx on public.security_events (domain, occurred_at) where domain is not null;
create index security_events_received_idx on public.security_events (received_at);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('user', 'group')),
  user_id uuid references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  rule_code text not null check (char_length(rule_code) <= 40),
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  -- Agrupa las señales de un mismo ataque en un solo incidente.
  dedupe_key text not null unique,
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  created_at timestamptz not null default now(),
  check ((scope = 'user' and user_id is not null and group_id is null)
      or (scope = 'group' and group_id is not null and user_id is null))
);
create index incidents_user_idx on public.incidents (user_id, last_seen desc);
create index incidents_group_idx on public.incidents (group_id, last_seen desc);

create table public.incident_events (
  incident_id uuid not null references public.incidents (id) on delete cascade,
  event_id bigint not null references public.security_events (id) on delete cascade,
  primary key (incident_id, event_id)
);
create index incident_events_event_idx on public.incident_events (event_id);

alter table public.telemetry_consents enable row level security;
alter table public.security_events enable row level security;
alter table public.incidents enable row level security;
alter table public.incident_events enable row level security;

create policy telemetry_consents_select on public.telemetry_consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy security_events_select on public.security_events for select to authenticated
  using (user_id = (select auth.uid()));
-- Los incidentes de grupo se leen solo por get_incidents(), que aplica plan y consentimiento.
create policy incidents_select on public.incidents for select to authenticated
  using (user_id = (select auth.uid()));
create policy incident_events_select on public.incident_events for select to authenticated
  using (exists (select 1 from public.incidents i where i.id = incident_id and i.user_id = (select auth.uid())));

revoke all on public.telemetry_consents, public.security_events, public.incidents, public.incident_events
  from anon, authenticated;
grant select on public.telemetry_consents, public.security_events, public.incidents, public.incident_events
  to authenticated;
grant select, insert, update, delete
  on public.telemetry_consents, public.security_events, public.incidents, public.incident_events
  to service_role;
