/**
 * SURVEY QUESTIONS — 15 sarcastic texts.
 *
 * ⚠️ PLACEHOLDER CONTENT FOR DEVELOPMENT. Q01 is the example sentence from the
 * research brief; Q02–Q15 are marked placeholders. Replace every entry with the
 * researchers' final texts, copied exactly (do not edit or translate them).
 *
 * How a question is written:
 *  - `segments` are the pieces of text AROUND the emoji slots.
 *  - One slot is rendered between each pair of neighbouring segments, so
 *    segments.length must equal slotCount + 1.
 *  - Use "" for an empty segment (for example when the slot is at the very end).
 *  - Spaces are kept exactly as written, so put a space before/after a slot if you want one.
 *  - `id` must be unique and stable (it is the key used in the database and exports).
 *
 * After changing this file, re-run `npm run gen:sql` and execute the generated SQL
 * in Supabase (see README → "Replacing questions and emojis").
 */
export interface Question {
  id: string;
  segments: string[];
  slotCount: 1 | 2;
}

export const QUESTIONS: Question[] = [
  { id: 'Q01', segments: ['Опять дедлайн перенесли на завтра, обожаю ', ''], slotCount: 1 },
  { id: 'Q02', segments: ['[ПЛЕЙСХОЛДЕР Q02] Первая часть текста ', ' вторая часть текста ', ''], slotCount: 2 },
  { id: 'Q03', segments: ['[ПЛЕЙСХОЛДЕР Q03] Текст с одним пропуском в конце ', ''], slotCount: 1 },
  { id: 'Q04', segments: ['[ПЛЕЙСХОЛДЕР Q04] Пропуск в середине ', ' и продолжение текста.'], slotCount: 1 },
  { id: 'Q05', segments: ['[ПЛЕЙСХОЛДЕР Q05] Первая часть ', ' вторая часть ', ''], slotCount: 2 },
  { id: 'Q06', segments: ['[ПЛЕЙСХОЛДЕР Q06] Текст с одним пропуском ', ''], slotCount: 1 },
  { id: 'Q07', segments: ['[ПЛЕЙСХОЛДЕР Q07] Текст с одним пропуском ', ''], slotCount: 1 },
  { id: 'Q08', segments: ['[ПЛЕЙСХОЛДЕР Q08] Первая часть ', ' вторая часть ', ''], slotCount: 2 },
  { id: 'Q09', segments: ['[ПЛЕЙСХОЛДЕР Q09] Текст с одним пропуском ', ''], slotCount: 1 },
  { id: 'Q10', segments: ['[ПЛЕЙСХОЛДЕР Q10] Текст с одним пропуском ', ''], slotCount: 1 },
  { id: 'Q11', segments: ['[ПЛЕЙСХОЛДЕР Q11] Первая часть ', ' вторая часть ', ''], slotCount: 2 },
  { id: 'Q12', segments: ['[ПЛЕЙСХОЛДЕР Q12] Текст с одним пропуском ', ''], slotCount: 1 },
  { id: 'Q13', segments: ['[ПЛЕЙСХОЛДЕР Q13] Текст с одним пропуском ', ''], slotCount: 1 },
  { id: 'Q14', segments: ['[ПЛЕЙСХОЛДЕР Q14] Первая часть ', ' вторая часть ', ''], slotCount: 2 },
  { id: 'Q15', segments: ['[ПЛЕЙСХОЛДЕР Q15] Текст с одним пропуском ', ''], slotCount: 1 },
];
