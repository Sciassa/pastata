#!/usr/bin/env bash
# Esegue migrazioni + test RLS su un Postgres locale effimero (nessun dato reale, nessuna rete).
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
TMP=$(mktemp -d)
PORT=${PGTEST_PORT:-55432}
RUNAS=""
if [ "$(id -u)" = "0" ]; then chown -R postgres "$TMP"; RUNAS="runuser -u postgres --"; fi
$RUNAS "$BIN/initdb" -D "$TMP/data" -A trust -U postgres >/dev/null
$RUNAS "$BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP" -l "$TMP/log" start >/dev/null
trap '$RUNAS "$BIN/pg_ctl" -D "$TMP/data" stop -m fast >/dev/null; rm -rf "$TMP"' EXIT
PSQL="psql -h $TMP -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A"
$PSQL -f supabase/tests/00_shim.sql
for f in supabase/migrations/*.sql; do PGOPTIONS="-c client_min_messages=warning" $PSQL -f "$f"; done
$PSQL -f supabase/tests/10_rls.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  //' | grep -v '^$'
bash supabase/tests/20_concurrency.sh "$PSQL"
