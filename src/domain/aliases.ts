/**
 * Ricette accorpate o sostituite (M04): il vecchio id resta valido e porta a quella che resta.
 * Preferiti, lista della spesa, diario e link condivisi salvati prima dell'accorpamento continuano a funzionare.
 * Generato dalla pipeline (data/aliases.json); gli alias si seguono fino in fondo, con un limite contro i cicli.
 */
import aliases from '@data/aliases.json';

const MAP = aliases as Record<string, string>;

export function resolveRecipeId(id: string): string {
  let cur = id;
  for (let i = 0; i < 5 && MAP[cur]; i++) cur = MAP[cur]!;
  return cur;
}

export function aliasEntries(): Array<[string, string]> {
  return Object.keys(MAP).map((k) => [k, resolveRecipeId(k)]);
}
