#!/usr/bin/env bash
# M08: due inserimenti contemporanei con un solo posto libero nel catalogo. Il trigger prende un lock consultivo:
# uno passa, l'altro viene rifiutato. Senza lock entrambi vedrebbero "un posto libero" e il tetto salterebbe.
# Chiamato da run.sh con $PSQL già configurato (connessione al Postgres effimero dei test).
set -euo pipefail
PSQL="$1"
$PSQL -c "update public.site_settings set value = jsonb_build_object('staticIds', (select jsonb_agg('s-' || g) from generate_series(1, 214) g)) where key = 'catalog_limits';
          delete from public.recipes where origin = 'custom';"
ins() {
  $PSQL -c "begin;
    insert into public.recipes (id, origin, status, data) values ('$1', 'custom', 'active',
      '{\"title\":\"Pasta $1\",\"ingredients\":[1],\"steps\":[1],\"servings\":2}');
    select pg_sleep(1.5);
    commit;" >/dev/null 2>"$2"
}
T=$(mktemp -d)
ins conc-a "$T/a" & A=$!
ins conc-b "$T/b" & B=$!
okA=0; okB=0
wait $A && okA=1 || true
wait $B && okB=1 || true
n=$($PSQL -c "select count(*) from public.recipes where origin = 'custom' and status = 'active'")
$PSQL -c "update public.site_settings set value = '{}' where key = 'catalog_limits';
          delete from public.recipes where id like 'conc-%';"
if [ "$n" = "1" ] && [ $((okA + okB)) = "1" ] && grep -q "catalogo pieno" "$T/a" "$T/b"; then
  echo "OK   concorrenza: due inserimenti con un solo posto, ne passa uno (215 rispettato)"
else
  echo "FAIL concorrenza: attive=$n, riusciti A=$okA B=$okB"; cat "$T/a" "$T/b"; exit 1
fi
rm -rf "$T"
