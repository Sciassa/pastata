/** Limiti della riscrittura: lunghezza del racconto, numero e lunghezza dei passaggi, risposta massima del modello. */
export const REWRITE_LIMITS = {
  minInputChars: 20,
  maxInputChars: 4000,
  maxIngredients: 45,
  maxSteps: 24,
  maxStepChars: 700,
  maxOutputTokens: 1100,
} as const;
