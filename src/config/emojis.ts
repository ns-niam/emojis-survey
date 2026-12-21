/**
 * EMOJI SET — the same 20 emojis are shown for every question and every participant.
 *
 * ⚠️ PLACEHOLDER SET FOR DEVELOPMENT. Replace with the researchers' final list.
 *
 * Rules:
 *  - Exactly 20 entries, all different.
 *  - Paste each emoji exactly as it should be stored. Variation selectors (U+FE0F)
 *    and multi-code-point sequences (ZWJ, skin tones) are preserved byte-for-byte.
 *  - The order of this array is the default display order in the circle
 *    (unless RANDOMIZE_EMOJI_ORDER is enabled in survey.config.ts).
 *  - After changing this file, re-run `npm run gen:sql` and execute the generated
 *    SQL in Supabase so the backend validates against the same set.
 */
export const EMOJIS: readonly string[] = [
  '😂', '😭', '🙂', '😊', '😍',
  '🥰', '😒', '🙄', '😤', '😡',
  '💀', '🤡', '👍', '👏', '🔥',
  '❤️', '🤦‍♀️', '🤷', '😐', '🫠',
];
