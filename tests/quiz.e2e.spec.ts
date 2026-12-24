import { expect, test, type Page } from '@playwright/test';

// The questions of Practice Grammar (apps/web/src/components/practice.tsx).

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 664 } });

interface Question {
  readonly id: string;
  readonly correctOptionId: string;
  readonly options: readonly { readonly id: string; readonly text: string }[];
  readonly wordId?: string;
  readonly ayah?: { readonly wordArabic: string };
}

async function questionsOf(page: Page, topic: string) {
  const response = await page.request.get(`/api/v1/practice?topic=${topic}`);
  return ((await response.json()) as { questions: readonly Question[] }).questions;
}
async function openQuiz(page: Page, topic: string) {
  await page.goto('/#surah=1');
  await page.locator('.bottom-nav button').nth(1).click();
  await page.locator(`[data-topic="${topic}"] .topic-start`).click();
  await expect(page.locator('.practice-option').first()).toBeVisible();
}
const option = (page: Page, id: string) => page.locator(`[data-answer="${id}"]`);
const next = (page: Page) => page.locator('.practice-actions .action').first();

test('a question about a word shows its ayah, with that word marked', async ({ page }) => {
  await page.goto('/');
  const topic = 'preposition';
  const questions = await questionsOf(page, topic);
  const about = questions.filter((question) => question.ayah);
  expect(about.length).toBeGreaterThan(0);
  await openQuiz(page, topic);
  for (const question of questions) {
    const ayah = page.locator('.practice-ayah');
    if (question.ayah) await expect(ayah.locator('mark')).toHaveText(question.ayah.wordArabic);
    else await expect(ayah).toHaveCount(0);
    await option(page, question.correctOptionId).click();
    await next(page).click();
    await expect(page.locator('.practice-feedback')).toBeVisible();
    await next(page).click();
  }
  await expect(page.locator('.practice-complete')).toBeVisible();
});

test('on a small phone the right answer, the explanation and the next button are in view', async ({
  page,
}) => {
  await page.goto('/');
  const topic = 'definite';
  const questions = (await questionsOf(page, topic)).slice(0, 4);
  await openQuiz(page, topic);
  for (const { id, options, correctOptionId } of questions) {
    await option(page, options.find((one) => one.id !== correctOptionId)!.id).click();
    await next(page).click();
    await expect(page.locator('.practice-feedback')).toBeFocused();
    const places = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        room: [box('.quiz-bar').bottom, innerHeight],
        right: [box('.practice-option.correct').top, box('.practice-option.correct').bottom],
        next: [box('.practice-actions .action').top, box('.practice-actions .action').bottom],
      };
    });
    for (const [top, bottom] of [places.right, places.next]) {
      expect(top!, id).toBeGreaterThanOrEqual(places.room[0]! - 1);
      expect(bottom!, id).toBeLessThanOrEqual(places.room[1]!);
    }
    await next(page).click();
  }
});

test('the search for a topic knows the other forms of a letter', async ({ page }) => {
  await page.goto('/#surah=1');
  await page.locator('.bottom-nav button').nth(1).click();
  const search = page.locator('.practice-view').getByRole('searchbox');
  const titles = page.locator('.topic-item [lang="ur"]');
  for (const typed of ['جملہ', 'جمله', 'جملۃ']) {
    await search.fill(typed);
    await expect(titles.first()).toContainText('جمل');
  }
});
