import { expect, test, type Page } from '@playwright/test';

// TEMPORARY scholar review. The endpoint is always mocked: these tests can run against the real
// deployment (BASE_URL) and must never write marks there. apps/api/src/reviews.test.ts covers saving.

interface Mark {
  topicId: string;
  reviewer: string;
  reviewed: boolean;
}

async function mockReviews(page: Page, options: { enabled?: boolean; fail?: boolean } = {}) {
  const posts: Mark[] = [];
  const reviews = new Map<string, { topicId: string; reviewer: string }>();
  await page.route('**/api/v1/reviews', async (route) => {
    if (route.request().method() === 'POST') {
      const mark = route.request().postDataJSON() as Mark;
      posts.push(mark);
      if (options.fail) return route.fulfill({ status: 500, json: {} });
      if (mark.reviewed) reviews.set(mark.topicId, mark);
      else reviews.delete(mark.topicId);
    }
    return route.fulfill({
      json: { enabled: options.enabled ?? true, reviews: [...reviews.values()] },
    });
  });
  return posts;
}

const lesson = (page: Page) => page.locator('dialog.topic-dialog[open]');
const popup = (page: Page) => page.locator('dialog.reviewer-dialog[open]');

async function openLesson(page: Page, index: number) {
  const item = page.locator('.topic-item').nth(index);
  await item.locator('.topic-open').click();
  await expect(lesson(page).locator('.topic-heading')).toBeVisible();
  return item;
}

async function openList(page: Page) {
  await page.goto('/');
  await page.locator('.bottom-nav button').nth(1).click();
  await expect(page.locator('.topic-item').first()).toBeVisible();
}

test('a scholar marks lessons and is asked for a name once per session', async ({ page }) => {
  const posts = await mockReviews(page);
  await openList(page);
  await expect(page.locator('.review-progress')).toHaveText(/^Reviewed: 0 \/ \d+$/);
  const first = await openLesson(page, 0);
  const box = lesson(page).getByRole('checkbox');

  // Cancelling the popup marks nothing and leaves the lesson open.
  await box.click();
  await expect(popup(page).getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(popup(page)).toHaveCount(0);
  await expect(lesson(page)).toBeVisible();
  await expect(box).not.toBeChecked();
  expect(posts).toHaveLength(0);

  await box.click();
  await expect(popup(page).getByRole('button', { name: 'Save' })).toBeDisabled();
  await popup(page).getByRole('textbox').fill('Mufti Ahmad');
  await page.keyboard.press('Enter');
  await expect(box).toBeChecked();
  await expect(lesson(page).locator('.review-check')).toHaveText('Reviewed by Mufti Ahmad');
  await lesson(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(first.locator('.reviewed-badge')).toHaveText('Reviewed · Mufti Ahmad');

  // The second lesson, after a reload in the same session, does not ask again.
  await page.reload();
  if (!(await page.locator('.topic-list').isVisible()))
    await page.locator('.bottom-nav button').nth(1).click();
  await openLesson(page, 1);
  await lesson(page).getByRole('checkbox').click();
  await expect(lesson(page).getByRole('checkbox')).toBeChecked();
  await expect(popup(page)).toHaveCount(0);
  expect(posts.map((mark) => mark.reviewer)).toEqual(['Mufti Ahmad', 'Mufti Ahmad']);

  // Unticking removes the mark.
  await lesson(page).getByRole('checkbox').click();
  await expect(lesson(page).getByRole('checkbox')).not.toBeChecked();
  expect(posts.at(-1)!.reviewed).toBe(false);
});

test('a failed save leaves the lesson unmarked and says so', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('quran-grammar.reviewer-name', 'A'));
  await mockReviews(page, { fail: true });
  await openList(page);
  await openLesson(page, 0);
  await lesson(page).getByRole('checkbox').click();
  await expect(lesson(page).getByRole('alert')).toBeVisible();
  await expect(lesson(page).getByRole('checkbox')).not.toBeChecked();
});

test('nothing is shown when the server has the review switched off', async ({ page }) => {
  await mockReviews(page, { enabled: false });
  await openList(page);
  await openLesson(page, 0);
  await expect(lesson(page).getByRole('checkbox')).toHaveCount(0);
  await expect(page.locator('.topic-footer, .review-progress')).toHaveCount(0);
});
