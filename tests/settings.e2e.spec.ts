import { expect, test, type Page } from '@playwright/test';

// What all settings have in common: two open tabs, a failed save, and the name of the browser tab.
test.use({ storageState: { cookies: [], origins: [] } });

async function openSettings(page: Page) {
  await page.goto('/');
  await expect(page.locator('.quran-word').first()).toBeVisible();
  await page.locator('.bottom-nav button').last().click();
}

test('two open tabs share the settings and never undo a choice of the other', async ({
  context,
}) => {
  const [one, other] = [await context.newPage(), await context.newPage()];
  await openSettings(one);
  await openSettings(other);
  const size = (page: Page, role: string) =>
    page.locator(`[data-text-size="${role}"] .text-size-value`);
  await one.locator('[data-text-size="quran"] [data-step="larger"]').click();
  await expect(size(other, 'quran')).toHaveText('115%');
  await other.locator('[data-text-size="translation"] [data-step="larger"]').click();
  await expect(size(one, 'translation')).toHaveText('115%');
  await other.locator('.theme-card').getByRole('button', { name: 'Dark' }).click();
  await expect(one.locator('html')).toHaveAttribute('data-theme', 'dark');
  await other.locator('.language-card').getByRole('button', { name: 'اردو' }).click();
  await expect(one.locator('html')).toHaveAttribute('lang', 'ur');
  expect(await one.evaluate(() => localStorage.getItem('quran-grammar.text-size'))).toBe(
    JSON.stringify({ quran: 1.15, translation: 1.15 }),
  );
});

test('a setting that is changed in another tab does not move the text', async ({ context }) => {
  const [one, other] = [await context.newPage(), await context.newPage()];
  await one.goto('/#surah=36&ayah=60');
  const first = one.locator('[data-word-id="36:60:1"]');
  await expect(first).toBeInViewport();
  await one.waitForTimeout(500);
  const top = async () => (await first.boundingBox())!.y;
  const before = await top();
  await openSettings(other);
  await other.locator('[data-text-size="quran"] [data-step="larger"]').click();
  await expect(one.locator('html')).toHaveAttribute('style', /--quran-text-scale: 1\.15/);
  await one.waitForTimeout(500);
  expect(Math.abs((await top()) - before)).toBeLessThan(40);
  await other.locator('label:has(input[data-layout="grammar"])').click();
  await expect(one.locator('.plain-reading')).toHaveCount(1);
  await one.waitForTimeout(500);
  await expect(one.locator('.ayah-selector')).toHaveAttribute('data-ayah', '60');
  await expect(first).toBeInViewport();
});

test('a choice that could not be saved applies, and the message is in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('No room', 'QuotaExceededError');
    };
  });
  // The end of this card is several screens further down.
  await page.locator('[data-option="scheherazade-new"]').click();
  await expect(page.locator('[data-option="scheherazade-new"] input')).toBeChecked();
  const message = page.getByRole('alert');
  await expect(message).toHaveText('This setting could not be saved. Try again.');
  await expect(message).toBeInViewport({ ratio: 1 });
  const [text, tabs] = [
    await message.boundingBox(),
    await page.locator('.bottom-nav').boundingBox(),
  ];
  expect(text!.y + text!.height).toBeLessThanOrEqual(tabs!.y);
});

test('the privacy page and the way back keep the language, the tab and the place', async ({
  page,
}) => {
  await openSettings(page);
  await expect(page).toHaveTitle('Settings · Quran Grammar');
  const link = page.locator('a[href="/privacy"]');
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page).toHaveTitle('Privacy policy · Quran Grammar');
  await page.locator('.language-button').click();
  await expect(page).toHaveTitle(/ · قرآن گرامر$/);
  await page.goBack();
  await expect(page).toHaveTitle('ترتیبات · قرآن گرامر');
  await expect(page.locator('.settings-view')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(link).toBeInViewport({ ratio: 1 });
});
