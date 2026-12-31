\set ON_ERROR_STOP 0
\set QUIET 1
\pset pager off
\echo '--- setup users: admin a..., other b...'
reset role;
insert into auth.users values ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000002');
insert into private.admins (user_id) values ('aaaaaaaa-0000-4000-8000-000000000001');

\echo '--- T1 anon reads flags (expect ads_banner f)'
set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);
select key, enabled from public.feature_flags;
\echo '--- T2 anon updates flag (expect permission denied)'
update public.feature_flags set enabled = true where key = 'ads_banner';
\echo '--- T3 anon reads private (expect permission denied)'
select count(*) from private.installs;
\echo '--- T4 anon calls ingest_usage / admin_stats / am_i_admin (expect 3x permission denied)'
select public.ingest_usage('3f2b8c1e-9a4d-4c7e-8b1a-2d5e6f708192', '{}', '[]');
select public.admin_stats(30);
select public.am_i_admin();
\echo '--- T4b anon inserts a flag (expect permission denied)'
insert into public.feature_flags (key) values ('evil');

\echo '--- T5 non-admin user updates flag (expect UPDATE 0) and am_i_admin f'
reset role; set role authenticated; select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', false);
\set QUIET 0
update public.feature_flags set enabled = true where key = 'ads_banner';
\set QUIET 1
select public.am_i_admin();
\echo '--- T6 non-admin admin_stats (expect not allowed)'
select public.admin_stats(30);
\echo '--- T6b non-admin changes description (expect permission denied)'
update public.feature_flags set description = 'x';

\echo '--- T7 admin without MFA (aal1): UPDATE 0, am_i_admin f'
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', false);
\set QUIET 0
update public.feature_flags set enabled = true where key = 'ads_banner';
\set QUIET 1
select public.am_i_admin();

\echo '--- T8 admin with MFA: UPDATE 1, am_i_admin t, history has 1 change'
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', false);
\set QUIET 0
update public.feature_flags set enabled = true where key = 'ads_banner';
\set QUIET 1
select public.am_i_admin();
select key, enabled, updated_by from public.feature_flags;
select jsonb_array_length(public.admin_flag_history(10)) as changes, public.admin_flag_history(10) -> 0 ->> 'new_enabled' as new_enabled;

\echo '--- T9 service_role ingests: 3 installs; bad days dropped'
reset role; set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select public.ingest_usage('11111111-0000-4000-8000-000000000001', '{"platform":"android","version":"1.0.0","os":"15","locale":"it-IT"}',
  jsonb_build_array(
    jsonb_build_object('name','app_open','day', current_date::text),
    jsonb_build_object('name','dish_logged','day', current_date::text,'detail','list'),
    jsonb_build_object('name','app_open','day', (current_date - 20)::text),
    jsonb_build_object('name','weigh_in','day', (current_date - 1)::text,'detail','list'))) as stored_expect_3;
select public.ingest_usage('22222222-0000-4000-8000-000000000002', '{"platform":"ios","version":"1.0.0","os":"18","locale":"it-IT"}',
  jsonb_build_array(jsonb_build_object('name','app_open','day', current_date::text))) as stored_expect_1;
select public.ingest_usage('33333333-0000-4000-8000-000000000003', '{"platform":"android","version":"1.0.1","os":"14","locale":"it-IT"}',
  '[]'::jsonb) as stored_expect_0;
select detail from private.usage_events where name = 'weigh_in';
\echo '--- T10 rate limit: 250 events in batches of 50 -> 199 more stored (200/day incl. earlier 1)'
select sum(public.ingest_usage('22222222-0000-4000-8000-000000000002', '{"platform":"ios","version":"1.0.0","os":"18","locale":"it-IT"}',
  (select jsonb_agg(jsonb_build_object('name','app_open','day', current_date::text)) from generate_series(1, 60)))) as stored
from generate_series(1, 5);
select count(*) as events_for_install_2 from private.usage_events where install_id = '22222222-0000-4000-8000-000000000002';

\echo '--- T11 nightly aggregation runs'
reset role;
select private.nightly_usage();
select day = current_date - 1 as is_yesterday, active_installs, events from private.usage_daily where active_installs > 0;

\echo '--- T12 admin stats: small counts hidden (2 installs -> null)'
set role authenticated; select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', false);
select s -> 'active' as active, s -> 'installs_total' as total, s -> 'platforms' as platforms, s -> 'retention' -> 'd1' as d1
from public.admin_stats(30) s;

\echo '--- T13 admin stats with 6 installs today: day = 6'
reset role; set role service_role;
select count(public.ingest_usage(gen_random_uuid(), '{"platform":"android","version":"1.0.0","os":"15","locale":"it-IT"}',
  jsonb_build_array(jsonb_build_object('name','app_open','day', current_date::text)))) from generate_series(1, 4);
reset role; set role authenticated; select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', false);
select s -> 'active' as active, s -> 'platforms' as platforms from public.admin_stats(30) s;

\echo '--- T14 forget_install removes install 1'
reset role; set role service_role;
select public.forget_install('11111111-0000-4000-8000-000000000001');
select count(*) as left_events from private.usage_events where install_id = '11111111-0000-4000-8000-000000000001';
select count(*) as left_installs from private.installs where install_id = '11111111-0000-4000-8000-000000000001';

\echo '--- T15 authenticated calls forget_install / ingest (expect permission denied x2)'
reset role; set role authenticated;
select public.forget_install('22222222-0000-4000-8000-000000000002');
select public.ingest_usage('22222222-0000-4000-8000-000000000002', '{}', '[]');
