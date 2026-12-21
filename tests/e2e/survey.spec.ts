import { expect, test } from '@playwright/test';
import { EMOJIS } from '../../src/config/emojis';
import { QUESTIONS } from '../../src/config/questions';
import {
  FIRST_TWO_SLOT_INDEX,
  SURVEY_VERSION,
  T,
  answerAllRemaining,
  answerByTap,
  emojiBtn,
  fillDemographics,
  goToQuestion,
  plannedAnswer,
  rest,
  resetData,
} from './helpers';

test.beforeEach(async () => {
  await resetData();
});

test('start over clears the saved draft and returns to the demographics form', async ({ page }) => {
  await fillDemographics(page);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: T.restartButton }).click();

  await expect(page.getByRole('heading', { name: T.surveyTitle })).toBeVisible();
  await expect(page.getByLabel(T.genderFemale)).not.toBeChecked();
  await expect(page.getByLabel(T.ageLabel)).toHaveValue('');
  await expect(page.getByRole('checkbox')).not.toBeChecked();
});

test('no hypotheses or emoji labels are shown; picker has exactly 20 emojis', async ({ page }) => {
  await fillDemographics(page);
  await expect(page.getByText(T.progress(1, QUESTIONS.length))).toBeVisible();
  await expect(page.getByText(T.reminder)).toBeVisible();
  const options = page.getByTestId('emoji-option');
  await expect(options).toHaveCount(20);
  expect(await options.evaluateAll((els) => els.map((e) => e.getAttribute('data-emoji')))).toEqual([...EMOJIS]);
  // no title tooltips
  expect(await options.evaluateAll((els) => els.filter((e) => e.hasAttribute('title')).length)).toBe(0);
  // no overlap between the (round) emoji buttons, and all inside the circle
  const boxes = await options.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  const circle = (await page.locator('.emoji-circle').boundingBox())!;
  const R = circle.width / 2, cx = circle.x + R, cy = circle.y + R;
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    expect(Math.hypot(ax - cx, ay - cy) + a.width / 2, `emoji ${i} outside circle`).toBeLessThanOrEqual(R);
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      const d = Math.hypot(ax - (b.left + b.width / 2), ay - (b.top + b.height / 2));
      expect(d, `emoji ${i} overlaps ${j}`).toBeGreaterThanOrEqual(a.width);
    }
  }
  const body = await page.locator('body').innerText();
  for (const word of ['hypothesis', 'H1', 'sarcasm']) expect(body.toLowerCase()).not.toContain(word.toLowerCase());
  // no preselected emotion
  expect(await page.locator('input[type=radio]:checked').count()).toBe(0);
});

test('one-slot question: tap insert, emotion required, removal resets emotion', async ({ page }) => {
  await fillDemographics(page);
  const next = page.getByRole('button', { name: T.nextButton });
  await expect(next).toBeDisabled();
  const radios = page.getByTestId('emotion-1').locator('input');
  await expect(radios.first()).toBeDisabled(); // no emoji yet

  await emojiBtn(page, '😂').click();
  await expect(emojiBtn(page, '😂')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('slot-1').click();
  await expect(page.getByTestId('slot-1')).toContainText('😂');
  await expect(page.getByTestId('emotion-1')).toContainText('😂');
  await expect(next).toBeDisabled(); // emotion still missing
  await page.getByTestId('emotion-1').getByLabel(T.negative).check();
  await expect(next).toBeEnabled();

  // remove by tapping the emoji inside the sentence
  await page.getByTestId('slot-1').click();
  await expect(page.getByTestId('slot-1')).not.toContainText('😂');
  await expect(emojiBtn(page, '😂')).toBeEnabled();
  expect(await page.locator('input[type=radio]:checked').count()).toBe(0);
  await expect(next).toBeDisabled();
});

test('two-slot question: drag and drop, duplicate prevention, replace, back restores answers', async ({ page }) => {
  await fillDemographics(page);
  await goToQuestion(page, FIRST_TWO_SLOT_INDEX);
  await expect(page.getByText(T.progress(FIRST_TWO_SLOT_INDEX + 1, QUESTIONS.length))).toBeVisible();
  expect(QUESTIONS[FIRST_TWO_SLOT_INDEX].slotCount).toBe(2);
  await expect(page.getByTestId('emotion-1')).toBeVisible();
  await expect(page.getByTestId('emotion-2')).toBeVisible();
  // availability was reset for the new question
  await expect(emojiBtn(page, '🙂')).toBeEnabled();

  // mouse drag into slot 2
  await emojiBtn(page, '😭').dragTo(page.getByTestId('slot-2'));
  await expect(page.getByTestId('slot-2')).toContainText('😭');
  await expect(emojiBtn(page, '😭')).toBeDisabled(); // cannot be used twice
  // dragging onto a filled slot does nothing
  await emojiBtn(page, '🔥').dragTo(page.getByTestId('slot-2'));
  await expect(page.getByTestId('slot-2')).toContainText('😭');
  await emojiBtn(page, '🔥').dragTo(page.getByTestId('slot-1'));
  await expect(page.getByTestId('slot-1')).toContainText('🔥');
  await page.getByTestId('emotion-1').getByLabel(T.positive).check();
  await page.getByTestId('emotion-2').getByLabel(T.negative).check();
  await expect(page.getByRole('button', { name: T.nextButton })).toBeEnabled();

  // replace slot 2: remove then select another
  await page.getByTestId('slot-2').click();
  await expect(page.getByTestId('emotion-2').locator('input:checked')).toHaveCount(0);
  await expect(page.getByTestId('emotion-1').getByLabel(T.positive)).toBeChecked(); // independent
  await expect(page.getByRole('button', { name: T.nextButton })).toBeDisabled();
  await answerByTapSlot(page, '❤️', 2, 'positive');
  await page.getByRole('button', { name: T.nextButton }).click();

  // go back twice and check restoration
  await page.getByRole('button', { name: T.backButton }).click();
  await expect(page.getByTestId('slot-1')).toContainText('🔥');
  await expect(page.getByTestId('slot-2')).toContainText('❤️');
  await expect(page.getByTestId('emotion-2').getByLabel(T.positive)).toBeChecked();
  await page.getByRole('button', { name: T.backButton }).click();
  await expect(page.getByTestId('slot-1')).toContainText(plannedAnswer(1)[0]);
});

async function answerByTapSlot(page: import('@playwright/test').Page, emoji: string, slot: number, emotion: 'positive' | 'negative') {
  await emojiBtn(page, emoji).click();
  await page.getByTestId(`slot-${slot}`).click();
  await page.getByTestId(`emotion-${slot}`).getByLabel(emotion === 'positive' ? T.positive : T.negative).check();
}

test('full survey: submit saves exactly once with exact Unicode, refresh keeps the thank-you screen', async ({ page }) => {
  await fillDemographics(page, T.genderOther, '31');
  await answerAllRemaining(page, 0);
  const finish = page.getByRole('button', { name: T.finishButton });
  await expect(finish).toBeEnabled();
  await finish.dblclick(); // double click must not create duplicates
  await expect(page.getByTestId('done')).toBeVisible();
  await expect(page.getByText(T.thanksTitle)).toBeVisible();
  await expect(page.getByText(T.thanksText)).toBeVisible();

  const { body: parts } = await rest('participants?select=*');
  expect(parts).toHaveLength(1);
  const p = parts[0];
  expect(p).toMatchObject({ source: 'human', gender: 'other', age: 31, consent: true, status: 'completed', survey_version: SURVEY_VERSION });
  expect(new Date(p.completed_at) >= new Date(p.started_at)).toBe(true);

  const { body: rows } = await rest(`responses?participant_id=eq.${p.participant_id}&order=presentation_order`);
  expect(rows).toHaveLength(15);
  for (let i = 0; i < 15; i++) {
    const r = rows[i];
    const q = QUESTIONS[i];
    const planned = plannedAnswer(i);
    expect(r.question_id).toBe(q.id);
    expect(r.presentation_order).toBe(i + 1);
    expect(r.slot_count).toBe(q.slotCount);
    expect(r.emoji_1).toBe(planned[0]);
    expect(r.emotion_1).toBe('positive');
    expect(r.emoji_2).toBe(q.slotCount === 2 ? planned[1] : null);
    expect(r.emotion_2).toBe(q.slotCount === 2 ? 'negative' : null);
    expect(r.emoji_presentation_order).toEqual([...EMOJIS]);
    expect(r.time_spent_seconds).toBeGreaterThan(0);
    expect(r.completed_text).toBe(q.segments[0] + planned[0] + q.segments[1] + (q.slotCount === 2 ? planned[1] + q.segments[2] : ''));
  }
  // exact code points survive (❤️ = U+2764 U+FE0F, 🤦‍♀️ = ZWJ sequence)
  const all = rows.flatMap((r: { emoji_1: string; emoji_2: string | null }) => [r.emoji_1, r.emoji_2]);
  expect(all).toContain('\u2764\uFE0F');
  expect(all).toContain('\u{1F926}\u200D\u2640\uFE0F');

  await page.reload();
  await expect(page.getByTestId('done')).toBeVisible();
  expect((await rest('participants?select=participant_id')).body).toHaveLength(1);
});

test('failed submission keeps answers and can be retried', async ({ page }) => {
  await fillDemographics(page);
  await answerAllRemaining(page, 0);
  let calls = 0;
  await page.route('**/rest/v1/rpc/submit_survey', async (route) => {
    calls++;
    if (calls === 1) await route.abort('internetdisconnected');
    else await route.continue();
  });
  await page.getByRole('button', { name: T.finishButton }).click();
  await expect(page.getByTestId('submit-error')).toBeVisible();
  await expect(page.getByTestId('done')).toHaveCount(0);
  expect((await rest('participants?status=eq.completed')).body).toHaveLength(0);
  // answers still there
  await expect(page.getByTestId('slot-1')).toContainText(plannedAnswer(14)[0]);
  // a page refresh in the failed state also keeps everything
  await page.reload();
  await expect(page.getByText(T.progress(15, QUESTIONS.length))).toBeVisible();
  await expect(page.getByTestId('slot-1')).toContainText(plannedAnswer(14)[0]);
  await page.getByRole('button', { name: T.backButton }).click();
  await expect(page.getByTestId('slot-1')).toContainText(plannedAnswer(13)[0]);
  await page.getByRole('button', { name: T.nextButton }).click();
  await page.getByRole('button', { name: T.finishButton }).click();
  await expect(page.getByTestId('done')).toBeVisible();
  expect((await rest('participants?status=eq.completed')).body).toHaveLength(1);
  expect((await rest('responses?select=question_id')).body).toHaveLength(15);
});

test('incomplete session is recorded as in_progress, not completed', async ({ page }) => {
  await fillDemographics(page, T.genderMale, '45');
  await answerByTap(page, ['🙂'], ['positive']);
  await expect.poll(async () => (await rest('participants?select=status,gender,age')).body).toEqual([
    { status: 'in_progress', gender: 'male', age: 45 },
  ]);
  expect((await rest('responses?select=question_id')).body).toHaveLength(0);
});

test('desktop layout: emotion panel is left of the text and picker', async ({ page }) => {
  await fillDemographics(page);
  const panel = await page.locator('.area-emotion').boundingBox();
  const text = await page.locator('.area-text').boundingBox();
  const picker = await page.locator('.emoji-circle').boundingBox();
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(text!.x);
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(picker!.x);
  await page.screenshot({ path: 'test-results/screens/desktop-question.png', fullPage: true });
});
