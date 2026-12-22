import type { Recipe } from './schema';

/**
 * La ricetta di esempio inserita dalla migrazione 0004 porta nel database due frasi personali. Le migrazioni già
 * applicate non si riscrivono e quelle nuove non toccano i dati esistenti: le frasi si sostituiscono quando la riga si
 * legge, e solo finché sono identiche a quelle di partenza. Alla prima modifica di Seppia il testo salvato è il suo.
 */
const OLD_DESCRIPTION = 'Una ricetta di esempio per iniziare il tuo ricettario: il classico di mezzanotte, pronto nel tempo di cottura della pasta.';
const OLD_NOTES = 'Questa ricetta l’ha preparata Pietro come esempio. Puoi modificarla, farla tua oppure eliminarla: la sezione è tua.';
export const EXAMPLE_DESCRIPTION = 'Il classico di mezzanotte, pronto nel tempo di cottura della pasta.';

export function neutralExample(r: Recipe): Recipe {
  if (!r.personal?.example) return r;
  const { notes, ...personal } = r.personal;
  return {
    ...r,
    description: r.description === OLD_DESCRIPTION ? EXAMPLE_DESCRIPTION : r.description,
    personal: notes === undefined || notes === OLD_NOTES ? personal : { ...personal, notes },
  };
}
