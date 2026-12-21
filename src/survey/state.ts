import { EMOJIS } from '../config/emojis';
import { QUESTIONS, type Question } from '../config/questions';
import { RANDOMIZE_EMOJI_ORDER, RANDOMIZE_QUESTION_ORDER, SURVEY_VERSION } from '../config/survey.config';
import { shuffle } from '../lib/text';
import type { AnswerPayload, Emotion, Gender } from '../lib/types';

export interface SlotAnswer {
  emoji: string | null;
  emotion: Emotion | null;
}

export type Screen = 'demographics' | 'instructions' | 'question' | 'done';

export interface SurveyState {
  surveyVersion: string;
  participantId: string;
  startedAt: string | null; // ISO, set when consent is given
  gender: Gender | null;
  age: string; // raw input, validated on continue
  consent: boolean;
  screen: Screen;
  qIndex: number; // index into questionOrder
  questionOrder: string[]; // question ids in presentation order
  emojiOrders: Record<string, string[]>; // per question id
  answers: Record<string, SlotAnswer[]>; // per question id, one entry per slot
  timeSpent: Record<string, number>; // seconds, accumulated across visits
}

export const questionById = new Map(QUESTIONS.map((q) => [q.id, q]));

export function newState(): SurveyState {
  const order = RANDOMIZE_QUESTION_ORDER ? shuffle(QUESTIONS.map((q) => q.id)) : QUESTIONS.map((q) => q.id);
  const emojiOrders: Record<string, string[]> = {};
  const answers: Record<string, SlotAnswer[]> = {};
  for (const q of QUESTIONS) {
    emojiOrders[q.id] = RANDOMIZE_EMOJI_ORDER ? shuffle(EMOJIS) : [...EMOJIS];
    answers[q.id] = Array.from({ length: q.slotCount }, () => ({ emoji: null, emotion: null }));
  }
  return {
    surveyVersion: SURVEY_VERSION,
    participantId: crypto.randomUUID(),
    startedAt: null,
    gender: null,
    age: '',
    consent: false,
    screen: 'demographics',
    qIndex: 0,
    questionOrder: order,
    emojiOrders,
    answers,
    timeSpent: {},
  };
}

// ---------------------------------------------------------------------------
// Answer operations (pure)
// ---------------------------------------------------------------------------

/** Puts an emoji into an empty slot. Returns the same object if not allowed. */
export function placeEmoji(slots: SlotAnswer[], slotIndex: number, emoji: string): SlotAnswer[] {
  if (slotIndex < 0 || slotIndex >= slots.length) return slots;
  if (slots[slotIndex].emoji !== null) return slots;
  if (slots.some((s) => s.emoji === emoji)) return slots; // no duplicates within a question
  return slots.map((s, i) => (i === slotIndex ? { emoji, emotion: null } : s));
}

/** Removes the emoji from a slot and resets its emotion. */
export function removeEmoji(slots: SlotAnswer[], slotIndex: number): SlotAnswer[] {
  return slots.map((s, i) => (i === slotIndex ? { emoji: null, emotion: null } : s));
}

export function setEmotion(slots: SlotAnswer[], slotIndex: number, emotion: Emotion): SlotAnswer[] {
  if (slots[slotIndex]?.emoji === null) return slots;
  return slots.map((s, i) => (i === slotIndex ? { ...s, emotion } : s));
}

export function isQuestionComplete(slots: SlotAnswer[] | undefined, q: Question): boolean {
  return (
    !!slots &&
    slots.length === q.slotCount &&
    slots.every((s) => s.emoji !== null && EMOJIS.includes(s.emoji) && (s.emotion === 'positive' || s.emotion === 'negative')) &&
    new Set(slots.map((s) => s.emoji)).size === slots.length
  );
}

// ---------------------------------------------------------------------------
// Demographics
// ---------------------------------------------------------------------------

export function parseAge(raw: string, min: number, max: number): number | null {
  if (!/^\d{1,3}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= min && n <= max ? n : null;
}

// ---------------------------------------------------------------------------
// Submission payload
// ---------------------------------------------------------------------------

export function buildAnswers(state: SurveyState): AnswerPayload[] {
  return state.questionOrder.map((qid, i) => {
    const q = questionById.get(qid);
    const slots = state.answers[qid];
    if (!q || !isQuestionComplete(slots, q)) throw new Error(`Question ${qid} is incomplete`);
    return {
      question_id: qid,
      presentation_order: i + 1,
      emoji_1: slots[0].emoji!,
      emotion_1: slots[0].emotion!,
      emoji_2: q.slotCount === 2 ? slots[1].emoji! : null,
      emotion_2: q.slotCount === 2 ? slots[1].emotion! : null,
      emoji_presentation_order: state.emojiOrders[qid],
      time_spent_seconds: Math.round((state.timeSpent[qid] ?? 0) * 10) / 10,
    };
  });
}

// ---------------------------------------------------------------------------
// Draft persistence (only a crash/refresh backup; the real storage is the database)
// ---------------------------------------------------------------------------

const DRAFT_KEY = `emoji-survey-draft:${SURVEY_VERSION}`;
const DONE_KEY = `emoji-survey-done:${SURVEY_VERSION}`;

function isValidDraft(s: unknown): s is SurveyState {
  if (!s || typeof s !== 'object') return false;
  const d = s as SurveyState;
  return (
    d.surveyVersion === SURVEY_VERSION &&
    typeof d.participantId === 'string' &&
    Array.isArray(d.questionOrder) &&
    d.questionOrder.length === QUESTIONS.length &&
    d.questionOrder.every((id) => questionById.has(id)) &&
    QUESTIONS.every((q) => d.answers?.[q.id]?.length === q.slotCount && d.emojiOrders?.[q.id]?.length === EMOJIS.length)
  );
}

export function loadDraft(): SurveyState | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return isValidDraft(d) && d.screen !== 'done' ? d : null;
  } catch {
    return null;
  }
}

export function saveDraft(state: SurveyState): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
  } catch {
    /* storage full or disabled: the survey still works, only refresh recovery is lost */
  }
}

export function markDone(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
    sessionStorage.setItem(DONE_KEY, '1');
  } catch {
    /* ignore */
  }
}

export function clearSavedProgress(): void {
  localStorage.removeItem(DRAFT_KEY);
  sessionStorage.removeItem(DONE_KEY);
}

/** True after a successful submission in this tab (so a refresh shows the thank-you screen). */
export function isDoneInThisTab(): boolean {
  try {
    return sessionStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}
