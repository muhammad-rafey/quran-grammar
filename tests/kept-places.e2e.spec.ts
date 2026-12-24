import { expect, test, type Locator, type Page } from '@playwright/test';

// The reader stays where they were: after a reload, and when a phone is turned
// (apps/web/src/left-at.ts, use-scroll-places.ts and use-kept-place.ts).

test.use({ storageState: { cookies: [], origins: [] } });

const phone = { width: 390, height: 844 };
const sideways = { width: 844, height: 390 };
const desktop = { width: 1280, height: 800 };

async function open(page: Page, hash: string) {
  await page.goto(`/${hash}`);
  await expect(page.locator('#reading [data-word-id]').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
/** Rolls the wheel over the middle of what is there, and waits until nothing moves any more. */
async function roll(page: Page, over: Locator, down: number) {
  const box = (await over.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  const middle = (from: number, size: number, end: number) =>
    (Math.max(from, 0) + Math.min(from + size, end)) / 2;
  await page.mouse.move(middle(box.x, box.width, width), middle(box.y, box.height, height));
  for (let step = 0; step < down / 100; step += 1) await page.mouse.wheel(0, 100);
  await page.waitForTimeout(400);
}
/** The first of these on the screen, and how much of its height has passed the line at the top. */
const placeOf = (page: Page, parts: string, line: string) =>
  page.evaluate(
    ([parts, line]) => {
      const top = document.querySelector(line!)?.getBoundingClientRect().bottom ?? 0;
      const all = [...document.querySelectorAll<HTMLElement>(parts!)];
      const index = all.findIndex((part) => part.getBoundingClientRect().bottom > top + 1);
      const box = all[index]?.getBoundingClientRect();
      // Not there yet after a reload.
      return box ? { index, passed: (top - box.top) / box.height } : { index: -1, passed: 0 };
    },
    [parts, line],
  );
const textPlace = (page: Page) => placeOf(page, '#reading [data-word-id]', '.study-sticky');
const lesson = (page: Page) => page.locator('dialog.topic-dialog[open] .topic-body');
const lessonPlace = (page: Page) =>
  placeOf(page, '.topic-body :is(p, li, h3, .action)', '.topic-dialog .topic-header');
const wordPage = (page: Page) => page.locator('.detail-scroll');
const wordPlace = (page: Page) => placeOf(page, '.detail-card > *', '.detail-topline');

/** The same place, give or take a pixel of the smallest part. */
async function expectPlace(
  now: () => ReturnType<typeof placeOf>,
  before: Awaited<ReturnType<typeof placeOf>>,
) {
  await expect
    .poll(async () => {
      const { index, passed } = await now();
      return index === before.index && Math.abs(passed - before.passed) < 0.06;
    })
    .toBe(true);
}

for (const [name, viewport] of [
  ['a phone', phone],
  ['a wide screen', desktop],
] as const) {
  test(`a reload opens the same place on ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, '#surah=2&ayah=282');
    await expect(page.locator('#ayah-282')).toBeInViewport();
    await roll(page, page.locator('#reading'), 600);
    const text = await textPlace(page);
    await page.reload();
    await expectPlace(() => textPlace(page), text);

    // A lesson, and the list below it.
    await page.locator('.bottom-nav button').nth(1).click();
    await roll(page, page.locator('.practice-view'), 900);
    const list = await page.evaluate(() => scrollY);
    const third = page.locator('.topic-open').nth(4);
    await third.scrollIntoViewIfNeeded();
    const top = await page.evaluate(() => scrollY);
    await third.click();
    await expect(lesson(page)).toBeVisible();
    await expect(page.locator('.topic-section').first()).toBeVisible();
    await roll(page, lesson(page), 700);
    const read = await lessonPlace(page);
    await page.reload();
    await expect(page.locator('.topic-section').first()).toBeVisible();
    await expectPlace(() => lessonPlace(page), read);
    await page.locator('.topic-header button').click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(top, -1);
    expect(list).toBeGreaterThan(0);
    // The text, too, although it was not on the screen.
    await page.locator('.bottom-nav button').first().click();
    await expectPlace(() => textPlace(page), text);

    // A word's page.
    await open(page, '#word=2:255:7');
    await page.reload();
    await expect(wordPage(page)).toBeVisible();
    await roll(page, wordPage(page), 500);
    const word = await wordPlace(page);
    await page.reload();
    await expect(wordPage(page)).toBeVisible();
    await expectPlace(() => wordPlace(page), word);
  });
}

test('what is open keeps its place when a phone is turned', async ({ page }) => {
  await page.setViewportSize(phone);
  const turn = async (now: () => ReturnType<typeof placeOf>) => {
    const before = await now();
    // More than once: the place must not move a little each time.
    for (const size of [sideways, phone, sideways, phone]) {
      await page.setViewportSize(size);
      await expectPlace(now, before);
    }
  };

  await open(page, '#word=2:255:7');
  await expect(wordPage(page)).toBeVisible();
  await roll(page, wordPage(page), 800);
  await turn(() => wordPlace(page));
  await page.keyboard.press('Escape');

  await page.locator('.ayah-selector').click();
  const grid = page.locator('.ayah-grid');
  await expect(grid).toBeVisible();
  await grid.evaluate((element) => element.scrollBy({ top: 1200, behavior: 'instant' }));
  const row = () =>
    grid.evaluate((element) => {
      const { top } = element.getBoundingClientRect();
      const buttons = [...element.querySelectorAll('button')];
      return buttons.find((button) => button.getBoundingClientRect().bottom > top + 1)!.textContent;
    });
  await page.waitForTimeout(200);
  const first = await row();
  expect(Number(first)).toBeGreaterThan(50);
  for (const size of [sideways, phone]) {
    await page.setViewportSize(size);
    await expect.poll(async () => Math.abs(Number(await row()) - Number(first))).toBeLessThan(6);
  }
  await page.keyboard.press('Escape');

  await page.locator('.bottom-nav button').nth(1).click();
  await page.locator('.topic-open').nth(2).click();
  await expect(page.locator('.topic-section').first()).toBeVisible();
  await roll(page, lesson(page), 1400);
  await turn(() => lessonPlace(page));
});

test('the filters move the text only while they are open', async ({ page }) => {
  await page.setViewportSize(phone);
  await open(page, '#surah=2&ayah=61');
  await expect(page.locator('#ayah-61')).toBeInViewport();
  await roll(page, page.locator('#reading'), 300);
  const before = await textPlace(page);
  for (let time = 0; time < 3; time += 1) {
    await page.locator('.filter-trigger').click();
    await expect(page.locator('#filter-panel')).toBeVisible();
    await page.locator('.filter-trigger').click();
    await expect(page.locator('#filter-panel')).toBeHidden();
    await expectPlace(() => textPlace(page), before);
  }
});
