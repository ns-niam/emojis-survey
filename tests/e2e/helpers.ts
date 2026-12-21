import { expect, type Page } from '@playwright/test';
import { EMOJIS } from '../../src/config/emojis';
import { QUESTIONS } from '../../src/config/questions';
import { LANGUAGE, SURVEY_VERSION } from '../../src/config/survey.config';
import { TEXTS } from '../../src/config/texts';
import type { Emotion } from '../../src/lib/types';

export const T = TEXTS[LANGUAGE];
export const FIRST_TWO_SLOT_INDEX = QUESTIONS.findIndex((q) => q.slotCount === 2);
export { SURVEY_VERSION };

export const SUPABASE_URL = process.env.SUPABASE_URL!;
export const SERVICE = process.env.SERVICE_ROLE_KEY!;
export const ANON = process.env.ANON_KEY!;

export async function rest(path: string, init: RequestInit = {}, key = SERVICE) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

export async function resetData() {
  await rest('participants?participant_id=not.is.null', { method: 'DELETE' });
}

export async function fillDemographics(page: Page, gender = T.genderFemale, age = '24') {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: T.surveyTitle })).toBeVisible();
  const cont = page.getByRole('button', { name: T.continueButton });
  await expect(cont).toBeDisabled();
  await page.getByLabel(gender).check();
  await page.getByLabel(T.ageLabel).fill(age);
  await expect(cont).toBeDisabled(); // consent still missing
  await page.getByRole('checkbox').check();
  await expect(cont).toBeEnabled();
  await cont.click();
  await expect(page.getByText(T.instructions)).toBeVisible();
  await page.getByRole('button', { name: T.startButton }).click();
}

export const emojiBtn = (page: Page, e: string) => page.locator(`[data-testid="emoji-option"][data-emoji="${e}"]`);

/** Answers the current question by tapping (click emoji, click slot) and choosing emotions. */
export async function answerByTap(page: Page, emojis: string[], emotions: Emotion[]) {
  for (let i = 0; i < emojis.length; i++) {
    await emojiBtn(page, emojis[i]).click();
    await page.getByTestId(`slot-${i + 1}`).click();
    await page.getByTestId(`emotion-${i + 1}`).getByLabel(emotions[i] === 'positive' ? T.positive : T.negative).check();
  }
}

/** Plan of answers used across tests: question index -> emojis. Uses ❤️ and 🤦‍♀️ to test Unicode. */
export function plannedAnswer(qIndex: number): string[] {
  const q = QUESTIONS[qIndex];
  const a = EMOJIS[(qIndex * 3) % 20];
  const b = EMOJIS[(qIndex * 3 + 15) % 20];
  return q.slotCount === 1 ? [a] : [a, b === a ? EMOJIS[(qIndex + 1) % 20] : b];
}

export async function answerAllRemaining(page: Page, fromIndex: number) {
  for (let i = fromIndex; i < QUESTIONS.length; i++) {
    await expect(page.getByText(T.progress(i + 1, QUESTIONS.length))).toBeVisible();
    const emojis = plannedAnswer(i);
    await answerByTap(page, emojis, emojis.map<Emotion>((_, k) => (k % 2 === 0 ? 'positive' : 'negative')));
    if (i < QUESTIONS.length - 1) await page.getByRole('button', { name: T.nextButton }).click();
  }
}

export async function goToQuestion(page: Page, targetIndex: number) {
  for (let i = 0; i < targetIndex; i++) {
    const emojis = plannedAnswer(i);
    await answerByTap(page, emojis, emojis.map(() => 'positive' as const));
    await page.getByRole('button', { name: T.nextButton }).click();
  }
}
