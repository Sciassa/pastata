import type { Technique } from '../constants';

/**
 * "Riscrivi in stile PASTATA?!": tipi condivisi tra Worker, sito e test.
 * Il modello riscrive il racconto; il codice controlla che non abbia aggiunto o cambiato nulla.
 */

export interface RewriteIngredient {
  name: string;
  qty: number | null;
  unit: string;
  optional?: boolean;
}

export interface RewriteInput {
  title: string;
  /** Etichetta italiana del formato, es. "spaghetti". */
  pastaShape: string;
  servings: number;
  ingredients: RewriteIngredient[];
  times?: { prep?: number | null; cook?: number | null; total?: number | null };
  /** Il racconto libero di Seppia. */
  text: string;
}

export interface DraftStep {
  text: string;
  minutes: number | null;
  timerMin: number | null;
  technique: Technique | null;
}

export interface ModelOutput {
  steps: DraftStep[];
  warnings: string[];
  missingInformation: string[];
}

/**
 * Tipo di differenza trovata tra racconto e riscrittura.
 * `length` vale per tutto il "testo in più": riscrittura troppo lunga rispetto al racconto,
 * oppure un passaggio che dal racconto non viene (per esempio la cottura della pasta mai raccontata).
 */
export type DiscrepancyKind =
  | 'schema'
  | 'time'
  | 'temperature'
  | 'quantity'
  | 'fraction'
  | 'ingredient'
  | 'negation'
  | 'omission'
  | 'timer'
  | 'absolute-quantity'
  | 'length';

export interface Discrepancy {
  kind: DiscrepancyKind;
  /** `block`: la riscrittura non si può usare così com'è. `warn`: da rileggere, ma non blocca. */
  severity: 'block' | 'warn';
  /** Frase breve da mostrare, in italiano. */
  message: string;
  /** Numero del passaggio (da 1), quando la differenza riguarda un passaggio preciso. */
  step?: number;
  /** Il pezzo di testo che ha fatto scattare il controllo. */
  detail?: string;
}

export interface RewriteResult {
  engine: 'ai' | 'fallback';
  /** false se c'è almeno una discrepanza `block`. */
  ok: boolean;
  /** Passaggi normalizzati (tipografia), anche quando `ok` è false. */
  steps: DraftStep[];
  discrepancies: Discrepancy[];
  /** Avvisi del modello (ripuliti) più i nostri avvisi non bloccanti (gli stessi messaggi delle discrepanze `warn`). */
  warnings: string[];
  /** Cose che sembrano mancare nel racconto: mai istruzioni inventate. */
  missingInformation: string[];
}
