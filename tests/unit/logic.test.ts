import { describe, expect, it, vi } from 'vitest';
import { EMOJIS } from '../../src/config/emojis';
import { QUESTIONS } from '../../src/config/questions';
import { SURVEY_VERSION } from '../../src/config/survey.config';
import { validateConfig } from '../../src/config/validateConfig';
import { codepoints, completedText, questionTemplate } from '../../src/lib/text';
import { isValidSupabaseUrl } from '../../src/lib/supabase';
import { parseAiCsv, parseAiJson, csvTemplate } from '../../src/researcher/aiImport';
import { toCsv } from '../../src/researcher/exporters';
import {
  clearSavedProgress,
  isQuestionComplete,
  parseAge,
  placeEmoji,
  removeEmoji,
  setEmotion,
  type SlotAnswer,
} from '../../src/survey/state';

const two = QUESTIONS.find((q) => q.slotCount === 2)!;
const empty = (): SlotAnswer[] => [{ emoji: null, emotion: null }, { emoji: null, emotion: null }];

describe('config', () => {
  it('is valid', () => expect(validateConfig()).toEqual([]));
  it('detects problems', () => {
    expect(validateConfig([{ id: 'A', segments: ['x'], slotCount: 1 }], ['😂', '😂'])).toHaveLength(4);
  });
});

describe('Supabase URL config', () => {
  it('accepts HTTP(S) project URLs and rejects malformed or non-HTTP URLs', () => {
    expect(isValidSupabaseUrl('https://project-ref.supabase.co')).toBe(true);
    expect(isValidSupabaseUrl('http://127.0.0.1:54321')).toBe(true);
    expect(isValidSupabaseUrl('')).toBe(false);
    expect(isValidSupabaseUrl('project-ref')).toBe(false);
    expect(isValidSupabaseUrl('ftp://project-ref.supabase.co')).toBe(false);
  });
});

describe('slot operations', () => {
  it('prevents duplicates and filling a filled slot', () => {
    let s = placeEmoji(empty(), 0, '😂');
    expect(placeEmoji(s, 1, '😂')).toBe(s);
    expect(placeEmoji(s, 0, '😭')).toBe(s);
    s = placeEmoji(s, 1, '😭');
    expect(s.map((x) => x.emoji)).toEqual(['😂', '😭']);
  });
  it('requires emotions and resets on removal', () => {
    let s = placeEmoji(placeEmoji(empty(), 0, '😂'), 1, '😭');
    expect(isQuestionComplete(s, two)).toBe(false);
    s = setEmotion(setEmotion(s, 0, 'positive'), 1, 'negative');
    expect(isQuestionComplete(s, two)).toBe(true);
    s = removeEmoji(s, 1);
    expect(s[1]).toEqual({ emoji: null, emotion: null });
    expect(s[0].emotion).toBe('positive');
    expect(setEmotion(s, 1, 'positive')).toBe(s); // no emotion without an emoji
  });
  it('parses age strictly', () => {
    expect(parseAge('25', 18, 99)).toBe(25);
    for (const bad of ['', '17', '100', '2.5', 'abc', '-20']) expect(parseAge(bad, 18, 99)).toBeNull();
  });
});

describe('saved survey progress', () => {
  it('clears both the in-progress draft and the completed-session marker', () => {
    const localRemoveItem = vi.fn();
    const sessionRemoveItem = vi.fn();
    vi.stubGlobal('localStorage', { removeItem: localRemoveItem });
    vi.stubGlobal('sessionStorage', { removeItem: sessionRemoveItem });

    try {
      clearSavedProgress();
      expect(localRemoveItem).toHaveBeenCalledWith(`emoji-survey-draft:${SURVEY_VERSION}`);
      expect(sessionRemoveItem).toHaveBeenCalledWith(`emoji-survey-done:${SURVEY_VERSION}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('text', () => {
  it('builds template and completed text', () => {
    const q = { id: 'X', segments: ['a ', ' b ', ''], slotCount: 2 as const };
    expect(questionTemplate(q)).toBe('a [1] b [2]');
    expect(completedText(q, ['❤️', '🤦‍♀️'])).toBe('a ❤️ b 🤦‍♀️');
  });
  it('shows exact code points', () => {
    expect(codepoints('❤️')).toBe('U+2764 U+FE0F');
    expect(codepoints('🤦‍♀️')).toBe('U+1F926 U+200D U+2640 U+FE0F');
  });
});

describe('csv', () => {
  it('adds BOM, quotes and CRLF', () => {
    const csv = toCsv([{ a: 'x,y', b: 'he said "hi"' }, { a: 'line\nbreak', b: null }], ['a', 'b']);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe('\uFEFFa,b\r\n"x,y","he said ""hi"""\r\n"line\nbreak",\r\n');
    expect(toCsv([{ a: 'x,y' }], ['a'], ';')).toBe('\uFEFFa\r\nx,y\r\n');
  });
});

describe('AI import parsing', () => {
  const run = (over: Record<string, unknown> = {}) => ({
    ai_run_id: 'r1', model_name: 'ChatGPT', model_version: 'v', generation_date: '2026-12-21', prompt_version: 'P1',
    answers: QUESTIONS.map((q, i) => ({ question_id: q.id, emoji_1: EMOJIS[i], emotion_1: 'positive',
      ...(q.slotCount === 2 ? { emoji_2: EMOJIS[19 - i], emotion_2: 'negative' } : {}) })),
    ...over,
  });
  it('accepts a valid run', () => {
    const r = parseAiJson(JSON.stringify({ survey_version: SURVEY_VERSION, runs: [run()] }));
    expect(r.errors).toEqual([]);
    expect(r.payload!.runs[0].answers).toHaveLength(15);
  });
  it('rejects missing metadata, answers and wrong version', () => {
    expect(parseAiJson(JSON.stringify({ survey_version: SURVEY_VERSION, runs: [run({ model_version: '' })] })).payload).toBeNull();
    expect(parseAiJson(JSON.stringify({ survey_version: SURVEY_VERSION, runs: [run({ answers: [] })] })).errors.join()).toContain('missing answers');
    expect(parseAiJson(JSON.stringify({ survey_version: 'other', runs: [run()] })).payload).toBeNull();
    expect(parseAiJson(JSON.stringify({ survey_version: SURVEY_VERSION, runs: [run(), run()] })).errors.join()).toContain('duplicate');
  });
  it('CSV template has one row per question and parses into errors only for blanks', () => {
    const t = csvTemplate();
    expect(t.trim().split('\r\n')).toHaveLength(16);
    expect(parseAiCsv(t).payload).toBeNull();
  });
});
