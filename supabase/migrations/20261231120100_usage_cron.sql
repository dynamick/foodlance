-- Nightly aggregation and retention of the usage data (see 20261231120000_admin_panel.sql).
-- Kept in its own migration: if pg_cron is not available, the job can also be
-- created from the dashboard (Integrations > Cron) with the same schedule and SQL.
create extension if not exists pg_cron;

-- 02:15 UTC every day.
select cron.schedule('foodlance-usage-nightly', '15 2 * * *', $$select private.nightly_usage()$$);
