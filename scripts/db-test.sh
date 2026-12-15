#!/usr/bin/env bash
# Applique les migrations sur une base Postgres JETABLE (locale ou CI), simulant
# Supabase, puis exécute les tests pgTAP. Ne jamais pointer vers un projet réel.
set -euo pipefail
cd "$(dirname "$0")/.."

PGHOST="${PGHOST:-/tmp}"
PGPORT="${PGPORT:-54329}"
PGUSER="${PGUSER:-postgres}"
DB="${DB_TEST_NAME:-dossier_test}"
export PGHOST PGPORT PGUSER

case "$PGHOST" in
  *supabase.co*|*supabase.com*) echo "Refus : base de test locale uniquement." >&2; exit 1 ;;
esac

psql -q -d postgres -v ON_ERROR_STOP=1 -c "drop database if exists ${DB}" -c "create database ${DB}"
PSQL=(psql -q -d "$DB" -v ON_ERROR_STOP=1 --no-psqlrc)
"${PSQL[@]}" -f supabase/tests/support/supabase-stub.sql >/dev/null
for f in supabase/migrations/*.sql; do
  "${PSQL[@]}" -f "$f" >/dev/null || { echo "Échec de la migration $f" >&2; exit 1; }
done
echo "✓ $(ls supabase/migrations/*.sql | wc -l) migrations appliquées"

if [ "${1:-}" = "--seed" ]; then
  "${PSQL[@]}" -f supabase/seed.sql >/dev/null
  echo "✓ seed fictif chargé"
  shift
fi

if [ "${1:-}" != "--no-tests" ]; then
  pg_prove -d "$DB" --ext .sql -r supabase/tests/pgtap
fi
