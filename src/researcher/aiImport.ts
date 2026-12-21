import Papa from 'papaparse';
import { EMOJIS } from '../config/emojis';
import { QUESTIONS } from '../config/questions';
import { SURVEY_VERSION } from '../config/survey.config';
import type { Emotion } from '../lib/types';

export interface AiAnswer {
  question_id: string;
  emoji_1: string;
  emotion_1: Emotion;
  emoji_2: string | null;
  emotion_2: Emotion | null;
}

export interface AiRun {
  ai_run_id: string;
  model_name: string;
  model_version: string;
  generation_date: string; // YYYY-MM-DD
  prompt_version: string;
  answers: AiAnswer[];
}

export interface AiImportPayload {
  survey_version: string;
  runs: AiRun[];
}

export interface ParseResult {
  payload: AiImportPayload | null; // null when there are errors
  errors: string[];
  warnings: string[];
}

const META_FIELDS = ['ai_run_id', 'model_name', 'model_version', 'generation_date', 'prompt_version'] as const;
export const AI_CSV_COLUMNS = [...META_FIELDS, 'question_id', 'emoji_1', 'emotion_1', 'emoji_2', 'emotion_2'];

const stripVS = (s: string) => s.replace(/\uFE0F/g, '');

/** Maps an emoji to the exact configured string. Tolerates a missing/extra U+FE0F (common when copying from chat UIs). */
function canonicalEmoji(raw: unknown, where: string, warnings: string[], errors: string[]): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) {
    errors.push(`${where}: emoji is missing`);
    return null;
  }
  if (EMOJIS.includes(s)) return s;
  const matches = EMOJIS.filter((e) => stripVS(e) === stripVS(s));
  if (matches.length === 1) {
    warnings.push(`${where}: "${s}" matched to the configured emoji "${matches[0]}" (variation selector difference)`);
    return matches[0];
  }
  errors.push(`${where}: "${s}" is not one of the 20 configured emojis`);
  return null;
}

function emotion(raw: unknown, where: string, warnings: string[], errors: string[]): Emotion | null {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'positive' || s === 'negative') return s;
  if (s === 'позитивный' || s === 'негативный') {
    warnings.push(`${where}: "${raw}" stored as ${s === 'позитивный' ? 'positive' : 'negative'}`);
    return s === 'позитивный' ? 'positive' : 'negative';
  }
  errors.push(`${where}: emotion must be "positive" or "negative" (got "${raw ?? ''}")`);
  return null;
}

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

/** Validates loosely-typed runs against the survey configuration. */
export function validateRuns(rawRuns: Record<string, unknown>[], surveyVersion: string): ParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const runs: AiRun[] = [];
  const seenRuns = new Set<string>();

  if (surveyVersion !== SURVEY_VERSION)
    errors.push(`File survey_version "${surveyVersion}" does not match the current survey version "${SURVEY_VERSION}"`);
  if (rawRuns.length === 0) errors.push('No runs found in the file');

  for (const raw of rawRuns) {
    const id = typeof raw.ai_run_id === 'string' ? raw.ai_run_id.trim() : String(raw.ai_run_id ?? '').trim();
    const label = id ? `Run ${id}` : 'A run';
    for (const f of META_FIELDS) if (blank(raw[f])) errors.push(`${label}: ${f} is required`);
    if (id && seenRuns.has(id)) errors.push(`${label}: duplicate ai_run_id in the file`);
    seenRuns.add(id);
    const date = String(raw.generation_date ?? '').trim();
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`${label}: generation_date must be YYYY-MM-DD (got "${date}")`);

    const rawAnswers = Array.isArray(raw.answers) ? (raw.answers as Record<string, unknown>[]) : [];
    const answers: AiAnswer[] = [];
    const seenQ = new Set<string>();
    for (const a of rawAnswers) {
      const qid = String(a.question_id ?? '').trim();
      const q = QUESTIONS.find((x) => x.id === qid);
      const where = `${label}, ${qid || '(no question_id)'}`;
      if (!q) {
        errors.push(`${where}: unknown question_id`);
        continue;
      }
      if (seenQ.has(qid)) {
        errors.push(`${where}: question answered twice`);
        continue;
      }
      seenQ.add(qid);
      const e1 = canonicalEmoji(a.emoji_1, `${where} slot 1`, warnings, errors);
      const m1 = emotion(a.emotion_1, `${where} slot 1`, warnings, errors);
      let e2: string | null = null;
      let m2: Emotion | null = null;
      if (q.slotCount === 2) {
        e2 = canonicalEmoji(a.emoji_2, `${where} slot 2`, warnings, errors);
        m2 = emotion(a.emotion_2, `${where} slot 2`, warnings, errors);
        if (e1 && e2 && e1 === e2) errors.push(`${where}: the same emoji is used in both slots`);
      } else if (!blank(a.emoji_2) || !blank(a.emotion_2)) {
        errors.push(`${where}: this question has only one slot, but emoji_2/emotion_2 is filled in`);
      }
      if (e1 && m1) answers.push({ question_id: qid, emoji_1: e1, emotion_1: m1, emoji_2: e2, emotion_2: m2 });
    }
    const missing = QUESTIONS.filter((q) => !seenQ.has(q.id)).map((q) => q.id);
    if (missing.length) errors.push(`${label}: missing answers for ${missing.join(', ')}`);

    runs.push({
      ai_run_id: id,
      model_name: String(raw.model_name ?? '').trim(),
      model_version: String(raw.model_version ?? '').trim(),
      generation_date: date,
      prompt_version: String(raw.prompt_version ?? '').trim(),
      answers: QUESTIONS.map((q) => answers.find((a) => a.question_id === q.id)).filter(Boolean) as AiAnswer[],
    });
  }
  return { payload: errors.length ? null : { survey_version: surveyVersion, runs }, errors, warnings };
}

export function parseAiJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (e) {
    return { payload: null, errors: [`Invalid JSON: ${(e as Error).message}`], warnings: [] };
  }
  const obj = (Array.isArray(data) ? { runs: data } : data) as { survey_version?: string; runs?: unknown };
  if (!obj || !Array.isArray(obj.runs)) return { payload: null, errors: ['JSON must contain a "runs" array'], warnings: [] };
  return validateRuns(obj.runs as Record<string, unknown>[], obj.survey_version ?? SURVEY_VERSION);
}

/** CSV: one row per run per question (columns: AI_CSV_COLUMNS). Comma or semicolon separated. */
export function parseAiCsv(text: string): ParseResult {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  if (parsed.errors.length)
    return { payload: null, errors: parsed.errors.map((e) => `CSV row ${(e.row ?? 0) + 2}: ${e.message}`), warnings: [] };
  const missingCols = AI_CSV_COLUMNS.filter((c) => !parsed.meta.fields?.includes(c));
  if (missingCols.length) return { payload: null, errors: [`CSV is missing columns: ${missingCols.join(', ')}`], warnings: [] };

  const runs = new Map<string, Record<string, unknown>>();
  const errors: string[] = [];
  for (const row of parsed.data) {
    const id = (row.ai_run_id ?? '').trim();
    if (!runs.has(id)) {
      const meta: Record<string, unknown> = { answers: [] };
      for (const f of META_FIELDS) meta[f] = row[f];
      runs.set(id, meta);
    }
    const run = runs.get(id)!;
    for (const f of META_FIELDS)
      if ((row[f] ?? '').trim() !== String(run[f] ?? '').trim()) errors.push(`Run ${id}: ${f} differs between rows`);
    (run.answers as unknown[]).push({
      question_id: row.question_id,
      emoji_1: row.emoji_1,
      emotion_1: row.emotion_1,
      emoji_2: row.emoji_2,
      emotion_2: row.emotion_2,
    });
  }
  const result = validateRuns([...runs.values()], SURVEY_VERSION);
  if (errors.length) return { payload: null, errors: [...new Set(errors), ...result.errors], warnings: result.warnings };
  return result;
}

export function jsonTemplate(): string {
  return JSON.stringify(
    {
      survey_version: SURVEY_VERSION,
      runs: [
        {
          ai_run_id: 'run01',
          model_name: '',
          model_version: '',
          generation_date: 'YYYY-MM-DD',
          prompt_version: '',
          answers: QUESTIONS.map((q) => ({
            question_id: q.id,
            emoji_1: '',
            emotion_1: '',
            ...(q.slotCount === 2 ? { emoji_2: '', emotion_2: '' } : {}),
          })),
        },
      ],
    },
    null,
    2,
  );
}

export function csvTemplate(): string {
  const lines = [AI_CSV_COLUMNS.join(',')];
  for (const q of QUESTIONS) lines.push(['run01', '', '', 'YYYY-MM-DD', '', q.id, '', '', '', ''].join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
