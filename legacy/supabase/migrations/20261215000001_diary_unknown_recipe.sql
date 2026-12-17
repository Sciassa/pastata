-- Una pastata può essere registrata senza sapere quale ricetta fosse (es. Pastata #001:
-- foto autentica, ricetta ignota). La ricetta si aggiunge in seguito, modificando la voce.
alter table public.diary_entries drop constraint if exists diary_entries_check;
