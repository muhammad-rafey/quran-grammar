import { expect, test } from '@playwright/test';

test('privacy policy and support pages open at their public addresses in both languages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy');
  await expect(page.locator('main')).toContainText('does not collect, share or sell');
  await expect(page.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', /^https:/);
  await page.getByRole('button', { name: 'اردو' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('رازداری کی پالیسی');
  await expect(page.locator('main')).toHaveAttribute('dir', 'rtl');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.goto('/support');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('مدد اور رابطہ');
});

test('the public pages use the Urdu font and the theme chosen in Settings', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('quran-grammar.ui-language', 'ur');
    localStorage.setItem('quran-grammar.urdu-font', 'noto-nastaliq');
    localStorage.setItem('quran-grammar.theme', 'dark');
  });
  await page.goto('/privacy');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveCSS('font-family', /^["']?Nastaliq/);
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(15, 23, 19)');
});
