import type { Language } from './texts';
export const LANGUAGE: Language = 'en';

/**
 * General survey settings.
 */

/** Stored with every participant. Bump it whenever questions or emojis change
 *  (e.g. 'v1' -> 'v2') so data collected with different content is never mixed. */
export const SURVEY_VERSION = 'v2-dev';

/** While true, a small "test content" notice is shown at the top of the survey.
 *  Set to false once the final 15 texts and 20 emojis are in place. */
export const CONTENT_IS_PLACEHOLDER = true;

/** Fixed order is the default for experimental consistency. If set to true, each
 *  participant gets a shuffled order; the order shown is recorded either way. */
export const RANDOMIZE_QUESTION_ORDER = false;
export const RANDOMIZE_EMOJI_ORDER = false;

/** Allowed age range on the demographics screen (the database accepts 10–120). */
export const AGE_MIN = 18;
export const AGE_MAX = 99;
