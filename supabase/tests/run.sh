#!/bin/sh
# Applies the migrations to a throwaway Postgres container and runs the access
# tests. Needs Docker and the postgres:17-alpine image. pg_cron is not in that
# image, so the cron migration is skipped here.
# Usage: npm run test:db   (then read the output: every "expect" line says what to see)
set -e
cd "$(dirname "$0")/.."
NAME=foodlance-pgtest
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run --rm -d --name "$NAME" -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT
until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 1
psql_run() { docker exec -i "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q; }
psql_run < tests/00_platform_stub.sql
for f in migrations/*.sql; do
  case "$f" in *_usage_cron.sql) continue ;; esac
  psql_run < "$f"
done
docker exec -i "$NAME" psql -U postgres < tests/admin_panel_test.sql
