import { expect, test, type Page } from '@playwright/test';
import { getUiStrings, type InterfaceLanguage } from '../packages/core/src/interface';

// What goes wrong outside the app: its own files, the connection, the server, a font, an address, and
// a browser that rewrites the page while it translates it.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

const ui = getUiStrings('en');
const word = (page: Page, id: string) => page.locator(`#reading [data-word-id="${id}"]`);
const sheet = (page: Page) => page.locator('dialog.word-sheet[open]');
const tab = (page: Page, index: number) => page.locator('.bottom-nav button').nth(index).click();

async function loadStudy(page: Page, hash = '') {
  await page.goto(`/${hash}`);
  await expect(page.locator('.quran-word')).toHaveCount(29);
}

for (const language of ['en', 'ur'] as InterfaceLanguage[]) {
  test(`a page whose app does not arrive says so and starts it on Try again (${language})`, async ({
    page,
  }) => {
    const text = getUiStrings(language);
    await page.addInitScript(
      (value) => localStorage.setItem('quran-grammar.ui-language', value),
      language,
    );
    let broken = true;
    // The app's own script: another file in development than in the built site.
    await page.route(/\/(src\/main\.tsx|assets\/index-.*\.js)/, (route) =>
      broken ? route.abort() : route.continue(),
    );
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', language === 'ur' ? 'rtl' : 'ltr');
    await expect(page.locator('html')).toHaveClass(/start-failed/);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(text.loadError);
    await expect(page.getByRole('alert')).toContainText(text.connectionHint);
    // In development the styles come with the app.
    if (await page.locator('link[rel="stylesheet"]').count())
      await expect(page.locator('.start-loading')).toBeHidden();
    broken = false;
    await page.getByRole('button', { name: text.retry }).click();
    await expect(page.locator('.quran-word')).toHaveCount(29);
    await expect(page.locator('#start')).toHaveCount(0);
  });
}

test('a fault of the server is not blamed on the connection', async ({ page }) => {
  let answer: { status: number; body: string } | null = null;
  let asked = 0;
  await page.route(/\/api\/v1\/surahs\/1$/, (route) => {
    asked += 1;
    return answer ? route.fulfill(answer) : route.abort();
  });
  await page.goto('/');
  const message = page.locator('.load-state');
  await expect(message).toContainText(ui.connectionHint);
  // One silent second try; the next one is the reader's. (React in development starts twice.)
  expect(asked).toBeGreaterThanOrEqual(2);
  expect(asked).toBeLessThanOrEqual(3);
  const again = message.getByRole('button', { name: ui.retry, exact: true });
  for (answer of [
    { status: 500, body: '{}' },
    { status: 200, body: '<html></html>' },
    { status: 200, body: '{"surah":{}}' },
  ]) {
    await again.click();
    // It can be seen that the page tries, also when the same answer comes at once.
    await expect(message).toContainText(ui.loading);
    await expect(message).toContainText(ui.serverHint);
    await expect(message).not.toContainText(ui.connectionHint);
  }
  await page.unroute(/\/api\/v1\/surahs\/1$/);
  await again.click();
  await expect(page.locator('.quran-word')).toHaveCount(29);
});

test('a font that cannot be loaded leaves the text in the default font until it can', async ({
  page,
}) => {
  let broken = true;
  await page.route(/\/fonts\/lateef/, (route) => (broken ? route.abort() : route.continue()));
  await loadStudy(page);
  await tab(page, 2);
  const option = page.locator('[data-option="lateef"]');
  const scale = () =>
    page.evaluate(() => document.documentElement.style.getPropertyValue('--urdu-scale'));
  const before = await scale();
  await option.click();
  await expect(option.locator('input')).toBeChecked();
  await expect(option.getByRole('status')).toHaveText(ui.fontFailed);
  // The size belongs to the font that is on screen.
  expect(await scale()).toBe(before);
  broken = false;
  await option.click();
  await expect(option.getByRole('status')).toHaveCount(0);
  await expect.poll(scale).not.toBe(before);
  // Back online, a font that failed before is there without a further tap.
  broken = true;
  await page.reload();
  await expect(option.getByRole('status')).toHaveText(ui.fontFailed);
  broken = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(option.getByRole('status')).toHaveCount(0);
});

for (const width of [390, 1280]) {
  test(`an address with a wrong word or none opens the nearest place at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const chip = page.locator('.ayah-selector');
    // A word too many: its ayah.
    await page.goto('/#word=36%3A40%3A999');
    await expect(chip).toHaveAttribute('data-ayah', '40');
    await expect(page.locator('#ayah-40')).toBeInViewport();
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForTimeout(1200);
    // Nothing that can be read: where the reader stopped, not the first Surah.
    for (const address of ['#word=nonsense', '#surah=999', '#somewhere']) {
      await page.goto('about:blank');
      await page.goto(`/${address}`);
      await expect(page.locator('.collection-trigger')).toContainText('Ya-Sin');
      await expect(chip).toHaveAttribute('data-ayah', '40');
    }
  });
}

test('turning a phone keeps the ayah that is being read', async ({ page }) => {
  await page.goto('/#surah=36&ayah=60');
  const chip = page.locator('.ayah-selector');
  await expect(chip).toHaveAttribute('data-ayah', '60');
  await page.waitForTimeout(600);
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    await expect(chip).toHaveAttribute('data-ayah', '60');
    await expect(page.locator('#ayah-60')).toBeInViewport();
  }
});

test('an ayah picker that is open while a phone is turned fits the new window', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/#surah=2&ayah=255');
  await expect(page.locator('#ayah-255')).toBeInViewport();
  await page.locator('.ayah-selector').click();
  const picker = page.locator('dialog.ayah-picker[open]');
  const grid = picker.locator('.ayah-grid');
  for (const [width, height, rows] of [
    [844, 390, 1],
    [390, 844, 6],
    [844, 390, 1],
    [820, 1180, 6],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const box = (await picker.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height + 0.5);
    // Enough of the numbers is there to choose from.
    const cell = (await grid.locator('button').first().boundingBox())!;
    expect((await grid.boundingBox())!.height).toBeGreaterThan(rows * cell.height);
  }
});

/** What the page translation of a browser does: every text moves into <font> elements. */
const translatePage = (page: Page) =>
  page.evaluate(() => {
    const kept = 'font, script, style, noscript, [translate="no"]';
    const wrap = (text: Text) => {
      if (!text.data.trim() || !text.parentElement || text.parentElement.closest(kept)) return;
      const font = document.createElement('font');
      text.replaceWith(font);
      font.textContent = text.data;
    };
    const wrapAll = (root: Node) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      while (walker.nextNode()) texts.push(walker.currentNode as Text);
      texts.forEach(wrap);
    };
    wrapAll(document.body);
    new MutationObserver((changes) => {
      for (const node of changes.flatMap((change) => [...change.addedNodes]))
        if (node instanceof Text) wrap(node);
        else if (node.nodeName !== 'FONT') wrapAll(node);
    }).observe(document.body, { childList: true, subtree: true });
  });

test('the page stays right while the browser translates it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Math.random = () => 0.42;
  });
  /** Everything that is on screen after each step. */
  const read = async (translated: boolean) => {
    await page.goto('about:blank');
    await loadStudy(page, '#surah=1');
    await page.evaluate(() => localStorage.clear());
    if (translated) await translatePage(page);
    const texts: string[] = [];
    const note = async () => {
      await page.waitForTimeout(150);
      texts.push(await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim()));
    };
    // The words in the sheet, a filter, the search for a Surah.
    await word(page, '1:1:2').click();
    for (let step = 0; step < 4; step += 1) {
      await sheet(page).getByRole('button', { name: 'Next word', exact: true }).click();
      await note();
    }
    await page.keyboard.press('Escape');
    await page.locator('.filter-trigger').click();
    for (const filter of ['verb', 'noun', 'all']) {
      await page.locator(`[data-pos="${filter}"]`).click();
      await note();
    }
    await page.locator('.collection-trigger').click();
    for (const query of ['ka', 'kahf', 'qwerty', '2:255', '']) {
      await page.getByRole('searchbox').fill(query);
      await note();
    }
    await page.keyboard.press('Escape');
    // The quiz, and the other language.
    await tab(page, 1);
    await page.locator('[data-practice="fatihah"]').click();
    for (let question = 0; question < 3; question += 1) {
      await page.locator('[data-answer]').first().click();
      await page.getByRole('button', { name: 'Check answer', exact: true }).click();
      await note();
      await page.getByRole('button', { name: /^(Next question|See result)$/ }).click();
      await note();
    }
    await page.locator('.quiz-bar button').click();
    await tab(page, 2);
    for (const language of ['ur', 'en']) {
      await page.locator(`[data-choice="${language}"]`).click();
      await note();
    }
    return texts;
  };
  const plain = await read(false);
  expect(await read(true)).toEqual(plain);
  expect(errors).toEqual([]);
});
