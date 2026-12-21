import type { Question } from '../config/questions';

/** Question text with slots shown as [1] / [2] (matches the backend). */
export function questionTemplate(q: Question): string {
  return q.segments.reduce((acc, seg, i) => acc + (i > 0 ? `[${i}]` : '') + seg, '');
}

/** Question text with the chosen emojis inserted (matches the backend). */
export function completedText(q: Question, emojis: (string | null)[]): string {
  return q.segments.reduce((acc, seg, i) => acc + (i > 0 ? emojis[i - 1] ?? '' : '') + seg, '');
}

/** "U+2764 U+FE0F" — makes the exact Unicode sequence visible in exports. */
export function codepoints(s: string | null | undefined): string {
  if (!s) return '';
  return Array.from(s)
    .map((c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'))
    .join(' ');
}

export function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
