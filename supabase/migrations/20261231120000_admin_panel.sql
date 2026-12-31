-- Admin panel backend (docs/piano-pannello-admin.md, phase 1).
--
-- What lives here:
-- - public.feature_flags: read by every app install, changed only by an admin;
-- - private.*: admins, flag audit, anonymous usage data and daily aggregates.
--   The private schema is not exposed by the Data API; it is reached only through
--   the functions below.
--
-- Usage data is opt-in (the app sends nothing without consent), keyed by a random
-- install id, and never contains kcal, weight, goals, dish names, device ids or IPs.
-- Counts between 1 and 4 are hidden (null) in every admin output.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

-- New functions in private are not executable by everyone (Postgres default).
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------

-- Who is an admin. Rows are added by hand with the SQL editor (service role);
-- no API can write here.
create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table private.admins enable row level security;
revoke all on table private.admins from public, anon, authenticated;

-- True only for a signed-in admin whose session passed multi-factor authentication
-- (aal2). The role is read from the table at every call, so removing a row takes
-- effect at once, without waiting for the token to expire.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.admins a where a.user_id = (select auth.uid()))
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;
grant execute on function private.is_admin() to authenticated, service_role;

-- For the app: show the panel or a neutral "no access" message.
create function public.am_i_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.is_admin();
$$;
revoke all on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Feature flags
-- ---------------------------------------------------------------------------

-- Contract with apps/mobile/src/flags.ts: the app reads key and enabled with the
-- publishable key and ignores keys it does not know. Defaults in the app are off.
create table public.feature_flags (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  enabled boolean not null default false,
  description text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.feature_flags enable row level security;
revoke all on table public.feature_flags from public, anon, authenticated;
grant select on table public.feature_flags to anon, authenticated;
-- Admins can only switch a flag: key and description come from migrations.
grant update (enabled) on table public.feature_flags to authenticated;
grant select, insert, update, delete on table public.feature_flags to service_role;

create policy "Flags are readable by every install"
  on public.feature_flags for select
  to anon, authenticated
  using (true);

create policy "Only admins switch flags"
  on public.feature_flags for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- Who changed which flag, and when.
create table private.flag_audit (
  id bigint generated always as identity primary key,
  flag_key text not null,
  old_enabled boolean,
  new_enabled boolean not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
alter table private.flag_audit enable row level security;
revoke all on table private.flag_audit from public, anon, authenticated;

create function private.on_flag_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  if new.enabled is distinct from old.enabled then
    insert into private.flag_audit (flag_key, old_enabled, new_enabled, changed_by)
    values (new.key, old.enabled, new.enabled, (select auth.uid()));
  end if;
  return new;
end;
$$;

create trigger feature_flags_audit
  before update on public.feature_flags
  for each row execute function private.on_flag_change();

insert into public.feature_flags (key, enabled, description)
values ('ads_banner', false, 'Banner AdMob in fondo a "Oggi" e ad "Andamento".');

-- ---------------------------------------------------------------------------
-- Usage data (opt-in, anonymous)
-- ---------------------------------------------------------------------------

-- One row per install that shares statistics. Only coarse technical data.
create table private.installs (
  install_id uuid primary key,
  first_seen date not null,
  last_seen date not null,
  platform text check (platform in ('ios', 'android')),
  app_version text check (char_length(app_version) <= 20),
  os_version text check (char_length(os_version) <= 20),
  locale text check (char_length(locale) <= 12)
);
alter table private.installs enable row level security;
revoke all on table private.installs from public, anon, authenticated;

-- Raw events, kept 90 days. `day` is the device's local day.
create table private.usage_events (
  id bigint generated always as identity primary key,
  install_id uuid not null,
  day date not null,
  name text not null check (
    name in ('app_open', 'dish_logged', 'eaten_updated', 'goal_set', 'weigh_in', 'reminder_enabled')
  ),
  -- Only for dish_logged: how the dish was identified. Never the dish itself.
  detail text check (detail in ('recognized', 'candidate', 'list')),
  received_at timestamptz not null default now()
);
create index usage_events_day_idx on private.usage_events (day);
create index usage_events_install_day_idx on private.usage_events (install_id, day);
alter table private.usage_events enable row level security;
revoke all on table private.usage_events from public, anon, authenticated;

-- Daily aggregates, kept 13 months. No install ids.
create table private.usage_daily (
  day date primary key,
  active_installs integer not null,
  new_installs integer not null,
  events jsonb not null default '{}'::jsonb,
  recognition jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now()
);
alter table private.usage_daily enable row level security;
revoke all on table private.usage_daily from public, anon, authenticated;

-- The ingest Edge Function runs with the secret key (service_role).
grant select, insert, update, delete on table private.installs, private.usage_events to service_role;
grant select, insert, update, delete on table private.usage_daily to service_role;

-- Most events stored per install and day; the rest is dropped silently.
create function private.max_events_per_day()
returns integer
language sql
immutable
set search_path = ''
as $$ select 200 $$;
grant execute on function private.max_events_per_day() to service_role;

-- Stores a batch already validated by the Edge Function. Days outside
-- [today - 7, today + 1] are dropped (UTC today, local device days).
-- Returns the number of events stored.
create function public.ingest_usage(p_install_id uuid, p_app jsonb, p_events jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_min date;
  v_max date;
  v_used integer;
  v_stored integer;
begin
  -- At most 50 events per batch, only days in the accepted window.
  select min((t.e ->> 'day')::date), max((t.e ->> 'day')::date)
    into v_min, v_max
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) with ordinality as t(e, n)
  where t.n <= 50
    and (t.e ->> 'day')::date between v_today - 7 and v_today + 1;

  if v_min is null then
    return 0;
  end if;

  insert into private.installs as i (install_id, first_seen, last_seen, platform, app_version, os_version, locale)
  values (
    p_install_id, v_min, v_max,
    p_app ->> 'platform', p_app ->> 'version', p_app ->> 'os', p_app ->> 'locale'
  )
  on conflict (install_id) do update set
    first_seen = least(i.first_seen, excluded.first_seen),
    last_seen = greatest(i.last_seen, excluded.last_seen),
    platform = excluded.platform,
    app_version = excluded.app_version,
    os_version = excluded.os_version,
    locale = excluded.locale;

  select count(*) into v_used
  from private.usage_events u
  where u.install_id = p_install_id and u.received_at >= v_today::timestamptz;

  insert into private.usage_events (install_id, day, name, detail)
  select
    p_install_id,
    (t.e ->> 'day')::date,
    t.e ->> 'name',
    case when t.e ->> 'name' = 'dish_logged' then nullif(t.e ->> 'detail', '') end
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) with ordinality as t(e, n)
  where t.n <= 50
    and (t.e ->> 'day')::date between v_today - 7 and v_today + 1
  order by t.n
  limit greatest(0, private.max_events_per_day() - v_used);
  get diagnostics v_stored = row_count;
  return v_stored;
end;
$$;
revoke all on function public.ingest_usage(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_usage(uuid, jsonb, jsonb) to service_role;

-- Consent revoked or "Cancella i miei dati": every row of that install goes.
-- Daily aggregates stay: they hold no install id.
create function public.forget_install(p_install_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from private.usage_events where install_id = p_install_id;
  delete from private.installs where install_id = p_install_id;
$$;
revoke all on function public.forget_install(uuid) from public, anon, authenticated;
grant execute on function public.forget_install(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Aggregation and retention
-- ---------------------------------------------------------------------------

create function private.aggregate_usage_day(p_day date)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into private.usage_daily (day, active_installs, new_installs, events, recognition, computed_at)
  values (
    p_day,
    (select count(distinct e.install_id) from private.usage_events e where e.day = p_day),
    (select count(*) from private.installs i where i.first_seen = p_day),
    coalesce(
      (select jsonb_object_agg(s.name, s.n)
         from (select e.name, count(*) as n from private.usage_events e where e.day = p_day group by e.name) s),
      '{}'::jsonb
    ),
    coalesce(
      (select jsonb_object_agg(s.detail, s.n)
         from (select e.detail, count(*) as n from private.usage_events e
               where e.day = p_day and e.name = 'dish_logged' and e.detail is not null
               group by e.detail) s),
      '{}'::jsonb
    ),
    now()
  )
  on conflict (day) do update set
    active_installs = excluded.active_installs,
    new_installs = excluded.new_installs,
    events = excluded.events,
    recognition = excluded.recognition,
    computed_at = excluded.computed_at;
$$;

-- Nightly: recomputes the last 7 days (events may arrive late from offline
-- devices), then applies retention: raw events 90 days, installs and
-- aggregates 13 months.
create function private.nightly_usage()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  d date;
begin
  for d in select generate_series(v_today - 7, v_today - 1, interval '1 day')::date loop
    perform private.aggregate_usage_day(d);
  end loop;
  delete from private.usage_events where day < v_today - 90;
  delete from private.installs where last_seen < v_today - 395;
  delete from private.usage_daily where day < v_today - 395;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin statistics
-- ---------------------------------------------------------------------------

-- Hides small counts so no single person can be singled out.
create function private.k(n bigint)
returns bigint
language sql
immutable
set search_path = ''
as $$ select case when n between 1 and 4 then null else n end $$;

create function private.k_object(o jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(e.key, to_jsonb(private.k((e.value #>> '{}')::bigint))),
    '{}'::jsonb
  )
  from jsonb_each(coalesce(o, '{}'::jsonb)) e;
$$;

-- Share of installs first seen at least p_n days ago (within the 90 days of raw
-- events) that came back exactly p_n days later. Null below 5 installs.
create function private.retention(p_n integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with cohort as (
    select i.install_id, i.first_seen
    from private.installs i
    where i.first_seen <= (now() at time zone 'utc')::date - p_n
      and i.first_seen > (now() at time zone 'utc')::date - 90 + p_n
  ),
  counted as (
    select
      count(*) as total,
      count(*) filter (
        where exists (
          select 1 from private.usage_events e
          where e.install_id = c.install_id and e.day = c.first_seen + p_n
        )
      ) as returned
    from cohort c
  )
  select jsonb_build_object(
    'cohort', private.k(total),
    'returned_pct', case when total >= 5 then round(100.0 * returned / total) end
  )
  from counted;
$$;

create function private.admin_stats(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 365);
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'generated_at', now(),
    'note', 'Solo installazioni che condividono le statistiche. null = meno di 5.',
    'active', jsonb_build_object(
      'day', private.k((select count(distinct e.install_id) from private.usage_events e where e.day = v_today)),
      'week', private.k((select count(distinct e.install_id) from private.usage_events e where e.day > v_today - 7)),
      'month', private.k((select count(distinct e.install_id) from private.usage_events e where e.day > v_today - 30))
    ),
    'installs_total', private.k((select count(*) from private.installs)),
    'daily', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'day', u.day,
                  'active', private.k(u.active_installs),
                  'new', private.k(u.new_installs),
                  'events', private.k_object(u.events),
                  'recognition', private.k_object(u.recognition)
                ) order by u.day)
         from private.usage_daily u
        where u.day > v_today - v_days),
      '[]'::jsonb
    ),
    'retention', jsonb_build_object(
      'd1', private.retention(1),
      'd7', private.retention(7),
      'd30', private.retention(30)
    ),
    'platforms', private.k_object(
      (select jsonb_object_agg(coalesce(s.platform, 'unknown'), s.n)
         from (select i.platform, count(*) as n from private.installs i
               where i.last_seen > v_today - 30 group by i.platform) s)
    ),
    'versions', private.k_object(
      (select jsonb_object_agg(coalesce(s.app_version, 'unknown'), s.n)
         from (select i.app_version, count(*) as n from private.installs i
               where i.last_seen > v_today - 30 group by i.app_version) s)
    )
  );
end;
$$;
grant execute on function private.admin_stats(integer) to authenticated;

create function public.admin_stats(p_days integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.admin_stats(p_days);
$$;
revoke all on function public.admin_stats(integer) from public, anon;
grant execute on function public.admin_stats(integer) to authenticated;

-- Last flag changes, for the panel.
create function private.admin_flag_history(p_limit integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce(
    (select jsonb_agg(to_jsonb(a) - 'id' order by a.changed_at desc)
       from (select * from private.flag_audit
             order by changed_at desc
             limit least(greatest(coalesce(p_limit, 20), 1), 100)) a),
    '[]'::jsonb
  );
end;
$$;
grant execute on function private.admin_flag_history(integer) to authenticated;

create function public.admin_flag_history(p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.admin_flag_history(p_limit);
$$;
revoke all on function public.admin_flag_history(integer) from public, anon;
grant execute on function public.admin_flag_history(integer) to authenticated;
