import { codepoints } from '../lib/text';
import type { ParticipantRow, ResponseRow } from '../lib/types';

export type Cell = string | number | boolean | null | undefined;
export type Row = Record<string, Cell>;

const PARTICIPANT_COLUMNS = [
  'participant_id',
  'source',
  'survey_version',
  'status',
  'gender',
  'age',
  'consent',
  'started_at',
  'completed_at',
  'ai_run_id',
  'ai_model_name',
  'ai_model_version',
  'ai_generation_date',
  'ai_prompt_version',
] as const;

export const PER_QUESTION_COLUMNS = [
  ...PARTICIPANT_COLUMNS,
  'question_id',
  'question_text',
  'presentation_order',
  'slot_count',
  'emoji_1',
  'emoji_1_codepoints',
  'emotion_1',
  'emoji_2',
  'emoji_2_codepoints',
  'emotion_2',
  'completed_text',
  'emoji_presentation_order',
  'time_spent_seconds',
];

export const PER_SLOT_COLUMNS = [
  ...PARTICIPANT_COLUMNS,
  'question_id',
  'question_text',
  'presentation_order',
  'slot_count',
  'slot_number',
  'emoji',
  'emoji_codepoints',
  'emotion',
  'completed_text',
  'emoji_presentation_order',
  'time_spent_seconds',
];

function participantCells(p: ParticipantRow): Row {
  const r: Row = {};
  for (const c of PARTICIPANT_COLUMNS) r[c] = p[c];
  return r;
}

/** Sorted join of responses with their participant. Responses without a participant are skipped. */
export function joinResponses(participants: ParticipantRow[], responses: ResponseRow[]) {
  const byId = new Map(participants.map((p) => [p.participant_id, p]));
  return responses
    .filter((r) => byId.has(r.participant_id))
    .map((r) => ({ p: byId.get(r.participant_id)!, r }))
    .sort((a, b) =>
      a.p.source !== b.p.source
        ? a.p.source.localeCompare(b.p.source)
        : (a.p.ai_run_id ?? '').localeCompare(b.p.ai_run_id ?? '', undefined, { numeric: true }) ||
          (a.p.completed_at ?? '').localeCompare(b.p.completed_at ?? '') ||
          a.p.participant_id.localeCompare(b.p.participant_id) ||
          a.r.presentation_order - b.r.presentation_order,
    );
}

export function perQuestionRows(joined: { p: ParticipantRow; r: ResponseRow }[]): Row[] {
  return joined.map(({ p, r }) => ({
    ...participantCells(p),
    question_id: r.question_id,
    question_text: r.question_text,
    presentation_order: r.presentation_order,
    slot_count: r.slot_count,
    emoji_1: r.emoji_1,
    emoji_1_codepoints: codepoints(r.emoji_1),
    emotion_1: r.emotion_1,
    emoji_2: r.emoji_2,
    emoji_2_codepoints: codepoints(r.emoji_2),
    emotion_2: r.emotion_2,
    completed_text: r.completed_text,
    emoji_presentation_order: r.emoji_presentation_order.join(' '),
    time_spent_seconds: r.time_spent_seconds,
  }));
}

export function perSlotRows(joined: { p: ParticipantRow; r: ResponseRow }[]): Row[] {
  const rows: Row[] = [];
  for (const { p, r } of joined) {
    for (let slot = 1; slot <= r.slot_count; slot++) {
      const emoji = slot === 1 ? r.emoji_1 : r.emoji_2;
      rows.push({
        ...participantCells(p),
        question_id: r.question_id,
        question_text: r.question_text,
        presentation_order: r.presentation_order,
        slot_count: r.slot_count,
        slot_number: slot,
        emoji,
        emoji_codepoints: codepoints(emoji),
        emotion: slot === 1 ? r.emotion_1 : r.emotion_2,
        completed_text: r.completed_text,
        emoji_presentation_order: r.emoji_presentation_order.join(' '),
        time_spent_seconds: r.time_spent_seconds,
      });
    }
  }
  return rows;
}

function csvCell(v: Cell, delimiter: string): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r') ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 CSV with BOM (so Excel shows Cyrillic and emojis correctly) and CRLF line endings. */
export function toCsv(rows: Row[], columns: readonly string[], delimiter: ',' | ';' = ','): string {
  const lines = [columns.map((c) => csvCell(c, delimiter)).join(delimiter)];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c], delimiter)).join(delimiter));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function toJsonExport(participants: ParticipantRow[], responses: ResponseRow[], meta: Record<string, unknown>): string {
  const byParticipant = new Map<string, ResponseRow[]>();
  for (const r of responses) {
    if (!byParticipant.has(r.participant_id)) byParticipant.set(r.participant_id, []);
    byParticipant.get(r.participant_id)!.push(r);
  }
  const out = {
    ...meta,
    exported_at: new Date().toISOString(),
    participant_count: participants.length,
    participants: participants.map((p) => ({
      ...p,
      responses: (byParticipant.get(p.participant_id) ?? []).sort((a, b) => a.presentation_order - b.presentation_order),
    })),
  };
  return JSON.stringify(out, null, 2);
}

export function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
