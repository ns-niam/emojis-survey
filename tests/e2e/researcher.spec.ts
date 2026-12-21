import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { EMOJIS } from '../../src/config/emojis';
import { QUESTIONS } from '../../src/config/questions';
import {
  ANON,
  FIRST_TWO_SLOT_INDEX,
  SERVICE,
  SUPABASE_URL,
  SURVEY_VERSION,
  T,
  answerAllRemaining,
  fillDemographics,
  rest,
  resetData,
} from './helpers';

const RESEARCHER = { email: 'researcher@example.test', password: 'test-password-123' };
const OUTSIDER = { email: 'outsider@example.test', password: 'test-password-456' };

async function ensureUser(u: { email: string; password: string }): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...u, email_confirm: true }),
  });
  if (res.ok) return (await res.json()).id;
  const list = await (await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } })).json();
  return list.users.find((x: { email: string }) => x.email === u.email).id;
}

async function token(u: { email: string; password: string }): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify(u),
  });
  return (await res.json()).access_token;
}

const rpc = (fn: string, args: unknown, bearer = ANON) =>
  fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

function aiRun(id: string, opts: { dropVS?: boolean } = {}) {
  return {
    ai_run_id: id,
    model_name: 'ChatGPT',
    model_version: 'test-model-1',
    generation_date: '2026-12-21',
    prompt_version: 'P1',
    answers: QUESTIONS.map((q, i) => ({
      question_id: q.id,
      // run uses ❤ without U+FE0F on Q01 to exercise the tolerant matching
      emoji_1: i === 0 && opts.dropVS ? '\u2764' : EMOJIS[i % 20],
      emotion_1: 'negative',
      ...(q.slotCount === 2 ? { emoji_2: EMOJIS[(i + 5) % 20], emotion_2: 'positive' } : {}),
    })),
  };
}

test.beforeAll(async () => {
  const id = await ensureUser(RESEARCHER);
  await ensureUser(OUTSIDER);
  await rest('researchers', { method: 'POST', body: JSON.stringify({ user_id: id }), headers: { Prefer: 'resolution=ignore-duplicates' } });
});
test.beforeEach(async () => {
  await resetData();
});

test('database security: participants and non-researchers cannot read or import', async ({ page }) => {
  await fillDemographics(page);
  await answerAllRemaining(page, 0);
  await page.getByRole('button', { name: T.finishButton }).click();
  await expect(page.getByTestId('done')).toBeVisible();

  // anon: no table access
  for (const t of ['participants', 'responses', 'researchers', 'survey_versions']) {
    const r = await rest(`${t}?select=*`, {}, ANON);
    expect(r.status, t).toBe(401);
  }
  // anon: no researcher functions
  expect((await rpc('import_ai_responses', { p_payload: { survey_version: SURVEY_VERSION, runs: [aiRun('x')] } })).status).toBe(401);
  expect((await rpc('register_survey_version', { p_version: 'x', p_emojis: [], p_questions: [] })).status).toBe(401);
  // signed-in user who is not a researcher: empty reads, import refused
  const outsider = await token(OUTSIDER);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/responses?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${outsider}` } });
  expect(await r.json()).toEqual([]);
  expect((await rpc('import_ai_responses', { p_payload: { survey_version: SURVEY_VERSION, runs: [aiRun('x')] } }, outsider)).status).toBe(403);
  // researcher can read
  const researcher = await token(RESEARCHER);
  const rr = await fetch(`${SUPABASE_URL}/rest/v1/responses?select=question_id`, { headers: { apikey: ANON, Authorization: `Bearer ${researcher}` } });
  expect(await rr.json()).toHaveLength(15);
});

test('backend validation rejects incomplete or invalid submissions', async () => {
  const base = {
    p_participant_id: crypto.randomUUID(),
    p_survey_version: SURVEY_VERSION,
    p_gender: 'female',
    p_age: 25,
    p_consent: true,
    p_started_at: new Date().toISOString(),
  };
  const answer = (q: (typeof QUESTIONS)[number], i: number) => ({
    question_id: q.id,
    presentation_order: i + 1,
    emoji_1: EMOJIS[0],
    emotion_1: 'positive',
    emoji_2: q.slotCount === 2 ? EMOJIS[1] : null,
    emotion_2: q.slotCount === 2 ? 'negative' : null,
    emoji_presentation_order: [...EMOJIS],
    time_spent_seconds: 3.2,
  });
  const good = QUESTIONS.map(answer);
  const cases: [string, object][] = [
    ['missing question', { p_answers: good.slice(0, 14) }],
    ['no consent', { p_consent: false, p_answers: good }],
    ['bad emotion', { p_answers: good.map((a, i) => (i === 0 ? { ...a, emotion_1: 'neutral' } : a)) }],
    ['missing emotion', { p_answers: good.map((a, i) => (i === 0 ? { ...a, emotion_1: null } : a)) }],
    ['emoji not in set', { p_answers: good.map((a, i) => (i === 0 ? { ...a, emoji_1: '🍕' } : a)) }],
    ['same emoji twice', { p_answers: good.map((a, i) => (i === FIRST_TWO_SLOT_INDEX ? { ...a, emoji_2: a.emoji_1 } : a)) }],
    ['missing second slot', { p_answers: good.map((a, i) => (i === FIRST_TWO_SLOT_INDEX ? { ...a, emoji_2: null } : a)) }],
    ['duplicate question', { p_answers: good.map((a, i) => (i === 2 ? { ...good[0], presentation_order: 3 } : a)) }],
    ['bad age', { p_age: 3, p_answers: good }],
    ['unknown version', { p_survey_version: 'nope', p_answers: good }],
  ];
  for (const [name, override] of cases) {
    const res = await rpc('submit_survey', { ...base, p_participant_id: crypto.randomUUID(), ...override });
    expect(res.status, name).toBe(400);
  }
  expect((await rest('participants?select=participant_id')).body).toHaveLength(0); // nothing half-saved

  const ok = await rpc('submit_survey', { ...base, p_answers: good });
  expect(ok.body.status).toBe('saved');
  const again = await rpc('submit_survey', { ...base, p_answers: good });
  expect(again.body.status).toBe('already_saved');
  expect((await rest('responses?select=question_id')).body).toHaveLength(15);
});

test('dashboard: login, AI import, filters, CSV/JSON exports', async ({ page }) => {
  // one human participant
  await fillDemographics(page, T.genderFemale, '22');
  await answerAllRemaining(page, 0);
  await page.getByRole('button', { name: T.finishButton }).click();
  await expect(page.getByTestId('done')).toBeVisible();
  // one incomplete participant (new tab => new session)
  const p2 = await page.context().newPage();
  await fillDemographics(p2, T.genderMale, '40');
  await p2.close();

  await page.goto('/researcher/');
  await page.getByLabel('Email').fill(RESEARCHER.email);
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Password').fill(RESEARCHER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('stat-human')).toHaveText('1');
  await expect(page.getByTestId('stat-ai')).toHaveText('0');
  await expect.poll(async () => page.getByTestId('stat-incomplete').innerText()).toBe('1');

  // AI import (JSON with two runs, one lacking U+FE0F)
  await page.getByRole('tab', { name: 'Import AI responses' }).click();
  const payload = { survey_version: SURVEY_VERSION, runs: [aiRun('run01', { dropVS: true }), aiRun('run02')] };
  await page.getByTestId('ai-file').setInputFiles({ name: 'ai.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
  await expect(page.getByTestId('ai-preview')).toContainText('2 run(s), 30 answers');
  await expect(page.getByTestId('ai-preview')).toContainText('variation selector');
  await page.getByTestId('ai-import').click();
  await expect(page.getByTestId('ai-status')).toContainText('Imported 2 AI run(s)');
  await expect(page.getByTestId('stat-ai')).toHaveText('2');
  // re-importing the same runs is blocked
  await page.getByTestId('ai-file').setInputFiles({ name: 'ai.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
  await expect(page.getByTestId('ai-preview')).toContainText('Already imported');
  await expect(page.getByTestId('ai-import')).toBeDisabled();
  // an invalid CSV is rejected with a message
  await page.getByTestId('ai-file').setInputFiles({
    name: 'bad.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('ai_run_id,model_name,model_version,generation_date,prompt_version,question_id,emoji_1,emotion_1,emoji_2,emotion_2\nr9,ChatGPT,x,2026-12-21,P1,Q01,🍕,positive,,\n'),
  });
  await expect(page.getByTestId('ai-preview')).toContainText('not one of the 20 configured emojis');
  await expect(page.getByTestId('ai-import')).toBeDisabled();

  const ai = (await rest('participants?source=eq.ai&order=ai_run_id')).body;
  expect(ai.map((p: { ai_model_version: string }) => p.ai_model_version)).toEqual(['test-model-1', 'test-model-1']);
  const q1 = (await rest(`responses?participant_id=eq.${ai[0].participant_id}&question_id=eq.Q01`)).body[0];
  expect(q1.emoji_1).toBe('\u2764\uFE0F'); // stored as the configured emoji

  // exports
  await page.getByRole('tab', { name: 'Responses', exact: true }).click();
  await expect(page.getByTestId('responses-table').locator('tbody tr')).toHaveCount(45);
  const slotsPerParticipant = QUESTIONS.reduce((n, q) => n + q.slotCount, 0);

  const grab = async (testId: string) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
    return readFileSync((await dl.path())!);
  };
  const csvQ = await grab('export-csv-question');
  expect([...csvQ.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM
  const qLines = csvQ.toString('utf8').trim().split('\r\n');
  expect(qLines).toHaveLength(1 + 45);
  expect(qLines[0]).toContain('emoji_1_codepoints');
  expect(csvQ.toString('utf8')).toContain('U+2764 U+FE0F');
  expect(csvQ.toString('utf8')).toContain(QUESTIONS[0].segments[0]);

  const csvS = await grab('export-csv-slot');
  expect(csvS.toString('utf8').trim().split('\r\n')).toHaveLength(1 + 3 * slotsPerParticipant);

  // filter: human only
  await page.getByTestId('filter-source').selectOption('human');
  await expect(page.getByTestId('responses-table').locator('tbody tr')).toHaveCount(15);
  const json = JSON.parse((await grab('export-json')).toString('utf8'));
  expect(json.participants).toHaveLength(1);
  expect(json.participants[0].source).toBe('human');
  expect(json.participants[0].responses).toHaveLength(15);
  await page.getByTestId('filter-source').selectOption('ai');
  await expect(page.getByTestId('responses-table').locator('tbody tr')).toHaveCount(30);
  await page.screenshot({ path: 'test-results/screens/dashboard.png', fullPage: false });
});
