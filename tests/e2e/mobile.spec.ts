import { expect, test, type Page } from '@playwright/test';
import {
  FIRST_TWO_SLOT_INDEX,
  T,
  answerAllRemaining,
  answerByTap,
  emojiBtn,
  fillDemographics,
  plannedAnswer,
  rest,
  resetData,
} from './helpers';

test.beforeEach(async () => {
  await resetData();
});

/** Real touch drag through Chrome DevTools Protocol (generates touch + pointer events). */
async function touchDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (p: { x: number; y: number }) => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
  for (let i = 1; i <= 12; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(p) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1000); // emulated touch: a tap right after a drag can be absorbed by Chrome's gesture detector
}

const center = async (page: Page, loc: ReturnType<Page['locator']>) => {
  const b = (await loc.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('mobile: touch drag, tap fallback, layout and full submission', async ({ page }) => {
  await fillDemographics(page);
  // layout: text, then picker, then emotion panel below the picker
  const text = (await page.locator('.area-text').boundingBox())!;
  const picker = (await page.locator('.emoji-circle').boundingBox())!;
  const panel = (await page.locator('.area-emotion').boundingBox())!;
  expect(picker.y).toBeGreaterThanOrEqual(text.y + text.height);
  expect(panel.y).toBeGreaterThanOrEqual(picker.y + picker.height);
  const vw = page.viewportSize()!.width;
  expect(picker.x).toBeGreaterThanOrEqual(0);
  expect(picker.x + picker.width).toBeLessThanOrEqual(vw);
  await page.screenshot({ path: 'test-results/screens/mobile-question.png', fullPage: true });

  // touch drag into the slot
  const slot = page.getByTestId('slot-1');
  await touchDrag(page, await center(page, emojiBtn(page, '😭')), await center(page, slot));
  await expect(slot).toContainText('😭');
  // tap to remove, then tap-tap to insert
  await slot.tap();
  await expect(slot).not.toContainText('😭');
  await emojiBtn(page, '👏').tap();
  await slot.tap();
  await expect(slot).toContainText('👏');
  await page.getByTestId('emotion-1').getByLabel(T.negative).tap();
  await page.getByRole('button', { name: T.nextButton }).tap();

  // Finish the next one-slot question before testing touch drag on the first two-slot question.
  await expect(page.getByText(T.progress(2, 15))).toBeVisible();
  await answerByTap(page, plannedAnswer(1), ['positive']);
  await page.getByRole('button', { name: T.nextButton }).tap();

  // two-slot question with touch drag
  await expect(page.getByText(T.progress(FIRST_TWO_SLOT_INDEX + 1, 15))).toBeVisible();
  await touchDrag(page, await center(page, emojiBtn(page, '🤡')), await center(page, page.getByTestId('slot-2')));
  await expect(page.getByTestId('slot-2')).toContainText('🤡');
  await expect(emojiBtn(page, '🤡')).toBeDisabled();
  await page.getByRole('button', { name: T.backButton }).tap();
  await expect(page.getByTestId('slot-1')).toContainText(plannedAnswer(1)[0]);
  await page.getByRole('button', { name: T.nextButton }).tap();
  await expect(page.getByTestId('slot-2')).toContainText('🤡');
  await page.getByTestId('slot-2').tap(); // clear so the helper can fill both slots

  await answerAllRemaining(page, FIRST_TWO_SLOT_INDEX);
  await page.getByRole('button', { name: T.finishButton }).tap();
  await expect(page.getByTestId('done')).toBeVisible();
  const { body } = await rest('responses?question_id=eq.Q01&select=emoji_1,emotion_1');
  expect(body).toEqual([{ emoji_1: '👏', emotion_1: 'negative' }]);
  await page.screenshot({ path: 'test-results/screens/mobile-done.png' });
});
