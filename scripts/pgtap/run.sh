#!/usr/bin/env bash
# Corre las migraciones y supabase/tests/*.test.sql en un Postgres desechable
# local (sin Docker), con pgTAP instalado. Uso: scripts/pgtap/run.sh
# Necesita: psql/createdb con permiso de superusuario (PGUSER), pgtap.
# Con Docker, lo mismo es `npx supabase test db`.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${TEST_DB:-stepup_test}
dropdb --if-exists "$DB" >/dev/null
createdb "$DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f scripts/pgtap/stub.sql >/dev/null
for f in supabase/migrations/*.sql; do
  # pg_cron y pg_net no existen fuera de Supabase: el stub los reemplaza.
  sed -E 's/^create extension if not exists (pg_cron|pg_net);/-- &/' "$f" \
    | psql -q -d "$DB" -v ON_ERROR_STOP=1 >/dev/null 2>/tmp/stepup-mig.err \
    || { echo "Falló $f"; cat /tmp/stepup-mig.err; exit 1; }
done
status=0
for t in supabase/tests/*.test.sql; do
  out=$(psql -q -At -d "$DB" -v ON_ERROR_STOP=1 -X -f "$t") || status=1
  printf '%s\n' "$out" | grep -E "^(not ok|ok|#|1\.\.)" || status=1
  # A failing case prints "not ok": CI must go red for it (audit 2026-12-14, QA-1).
  if printf '%s\n' "$out" | grep -q "^not ok"; then status=1; fi
done
exit $status
