import { expect, test, type Page } from '@playwright/test';

type Report = {
  kind: string;
  platform: string;
  message: string;
  screen: string;
  area: string | null;
};

/** Collects what the page would send; nothing reaches a real error log. */
async function collectReports(page: Page, status = 204) {
  const reports: Report[] = [];
  const answer = { status };
  await page.route('**/api/v1/errors', async (route) => {
    reports.push(...(route.request().postDataJSON() as { reports: Report[] }).reports);
    await route.fulfill({ status: answer.status });
  });
  return { reports, answer };
}
const ready = (page: Page) =>
  expect(page.locator('.quran-word').first()).toBeVisible({ timeout: 20_000 });

test('a page that cannot be drawn shows a message instead of nothing, and is reported', async ({
  page,
}) => {
  const { reports } = await collectReports(page);
  await page.addInitScript(() => {
    const original = window.matchMedia;
    Object.assign(window, { repair: () => (window.matchMedia = original) });
    window.matchMedia = () => {
      throw new Error('drawing failed');
    };
  });
  await page.goto('/#word=2:255:1');
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert.getByRole('heading')).toHaveText('Something went wrong');
  await expect.poll(() => reports.length).toBeGreaterThan(0);
  expect(reports[0]).toMatchObject({
    kind: 'screen',
    platform: 'web',
    message: 'Error: drawing failed',
    screen: '/#word=2:255:1',
  });
  // Trying again works once the cause is gone.
  await page.evaluate(() => (window as unknown as { repair: () => void }).repair());
  await alert.getByRole('button', { name: 'Try again' }).click();
  await ready(page);
});

test('a place that cannot be drawn can be left for Al-Fatihah', async ({ page }) => {
  await collectReports(page);
  await page.addInitScript(() => {
    const { get } = URLSearchParams.prototype;
    URLSearchParams.prototype.get = function (name) {
      const value = get.call(this, name);
      if (value === '108') throw new Error('drawing failed');
      return value;
    };
  });
  await page.goto('/#surah=108');
  const alert = page.getByRole('main').getByRole('alert');
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(alert.getByRole('heading')).toHaveText('Something went wrong');
  await alert.getByRole('button', { name: 'Go to Al-Fatihah' }).click();
  await ready(page);
  await expect(page).toHaveURL(/#surah=1$/);
});

test('errors in the background are reported once and never disturb the reader', async ({
  page,
}) => {
  const { reports } = await collectReports(page);
  await page.goto('/');
  await ready(page);
  await page.evaluate(() => {
    for (let index = 0; index < 5; index += 1)
      window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('late failure') }));
    void Promise.reject(new Error('nobody listened'));
    // Not ours, or harmless: an extension, an aborted request, a notice without an error.
    const extension = new Error('extension');
    extension.stack = 'at chrome-extension://abc/content.js:1:1';
    window.dispatchEvent(new ErrorEvent('error', { error: extension }));
    void Promise.reject(new DOMException('stopped', 'AbortError'));
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop' }));
  });
  await expect.poll(() => reports.length).toBe(2);
  await page.waitForTimeout(300);
  expect(reports.map((report) => [report.kind, report.area, report.message])).toEqual([
    ['error', null, 'TypeError: late failure'],
    ['error', 'promise', 'Error: nobody listened'],
  ]);
  await expect(page.locator('.quran-word').first()).toBeVisible();
});

test('a report that could not be sent is kept and sent by the next visit', async ({ page }) => {
  const { reports, answer } = await collectReports(page, 503);
  await page.goto('/');
  await ready(page);
  await page.evaluate(() =>
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('while the log was down') })),
  );
  await expect.poll(() => reports.length).toBe(1);
  answer.status = 204;
  await page.reload();
  await expect.poll(() => reports.length).toBe(2);
  expect(reports[1]).toEqual(reports[0]);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('quran-grammar.error-reports')))
    .toBeNull();
});
