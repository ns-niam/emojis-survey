import { EMOJIS } from './emojis';
import { QUESTIONS, type Question } from './questions';

/** Returns a list of problems with the configuration (empty = OK). */
export function validateConfig(questions: Question[] = QUESTIONS, emojis: readonly string[] = EMOJIS): string[] {
  const errors: string[] = [];
  if (questions.length !== 15) errors.push(`Expected 15 questions, found ${questions.length}.`);
  const ids = new Set<string>();
  for (const q of questions) {
    if (!q.id) errors.push('A question has an empty id.');
    if (ids.has(q.id)) errors.push(`Duplicate question id ${q.id}.`);
    ids.add(q.id);
    if (q.slotCount !== 1 && q.slotCount !== 2) errors.push(`${q.id}: slotCount must be 1 or 2.`);
    if (q.segments.length !== q.slotCount + 1)
      errors.push(`${q.id}: segments.length (${q.segments.length}) must equal slotCount + 1 (${q.slotCount + 1}).`);
  }
  if (emojis.length !== 20) errors.push(`Expected 20 emojis, found ${emojis.length}.`);
  if (new Set(emojis).size !== emojis.length) errors.push('The emoji list contains duplicates.');
  if (emojis.some((e) => !e || e.trim() !== e)) errors.push('Emoji entries must not be empty or contain spaces.');
  return errors;
}
