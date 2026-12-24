import { expect, test, type Page } from '@playwright/test';

// Back: the browser's button, the back gesture of a phone, and the Back and Close buttons in the page
// all return to the screen below (apps/web/src/practice-history.ts).

const phone = { width: 390, height: 844 };
const tablet = { width: 820, height: 1180 };

async function loadStudy(page: Page, hash = '') {
  await page.goto(`/${hash}`);
  await expect(page.locator('.quran-word')).toHaveCount(29);
}

const tab = (page: Page, name: string) =>
  page.locator('.bottom-nav').getByRole('button', { name, exact: true }).click();
async function openPracticeGrammar(page: Page, nav = 'Practice Grammar') {
  await tab(page, nav);
  await expect(page.locator('.practice-view')).toBeVisible();
}

const text = (page: Page) => page.locator('#reading');
const word = (page: Page, id: string) => page.locator(`#reading [data-word-id="${id}"]`);
const sheet = (page: Page) => page.locator('dialog.word-sheet[open]');
const place = (page: Page) => sheet(page).locator('.word-location');
const closeSheet = (page: Page) =>
  sheet(page).getByRole('button', { name: 'Close', exact: true }).click();
const quiz = (page: Page) => page.locator('.practice-card');
const topicList = (page: Page) => page.locator('.topic-list');
const topicDialog = (page: Page) => page.locator('dialog.topic-dialog[open]');
const example = (page: Page) => topicDialog(page).locator('[data-example]');
const backButton = (page: Page, name = 'Back') =>
  page.locator('.quiz-bar').getByRole('button', { name, exact: true });
/** The same button stands above and below the topic's text. */
const practiseTopic = (page: Page) =>
  topicDialog(page)
    .getByRole('button', { name: /^Practice this topic/ })
    .first()
    .click();
/** Opens the word of an example, and returns its id. */
async function openExample(page: Page, index: number) {
  const id = (await example(page).nth(index).getAttribute('data-example'))!;
  await example(page).nth(index).getByRole('button').click();
  await expect(topicDialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(`/#word=${encodeURIComponent(id)}`);
  return id;
}

test('the quiz Back button is prominent, at the top and keyboard accessible', async ({ page }) => {
  await loadStudy(page);
  await openPracticeGrammar(page);
  await page.locator('[data-practice="fatihah"]').click();
  await expect(quiz(page)).toBeVisible();
  const back = backButton(page);
  const box = (await back.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  // Right above the card, where the page begins.
  const above = (await quiz(page).boundingBox())!.y - (box.y + box.height);
  expect(above).toBeGreaterThanOrEqual(0);
  expect(above).toBeLessThan(40);
  await expect(back.locator('svg')).toHaveCount(1);
  // Focus starts on the question; Shift+Tab reaches Back, Enter goes back to the list.
  await expect(quiz(page).locator('.practice-prompt')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(quiz(page)).toHaveCount(0);
  await expect(page.locator('[data-practice="fatihah"]')).toBeFocused();
});

test('in-app Back and browser Back both return from a quiz to the topic list', async ({ page }) => {
  await loadStudy(page, '#word=1:1:3');
  await openPracticeGrammar(page);
  const first = page.locator('.topic-item').first();
  const topicId = (await first.getAttribute('data-topic'))!;

  // In-app Back. A quiz has no tabs; they are there again with the list.
  await first.locator('.topic-start').click();
  await expect(quiz(page)).toBeVisible();
  await expect(page.locator('.bottom-nav')).toBeHidden();
  await backButton(page).click();
  await expect(quiz(page)).toHaveCount(0);
  await expect(topicList(page)).toBeVisible();
  await expect(page.locator('.bottom-nav')).toBeVisible();
  await expect(page.locator(`[data-practice="${topicId}"]`)).toBeFocused();

  // Browser Back, then Forward reopens the quiz and Back leaves it again.
  await first.locator('.topic-start').click();
  await expect(quiz(page)).toBeVisible();
  await page.goBack();
  await expect(quiz(page)).toHaveCount(0);
  await expect(topicList(page)).toBeVisible();
  await expect(page.locator('.bottom-nav button.active')).toHaveText('Practice Grammar');
  await page.goForward();
  await expect(quiz(page)).toBeVisible();
  await page.goBack();
  await expect(topicList(page)).toBeVisible();

  // The same for the Al-Fatihah quick practice; the deep-link hash is untouched throughout.
  await page.locator('[data-practice="fatihah"]').click();
  await expect(page.getByRole('region', { name: 'Quick practice', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-practice="fatihah"]')).toBeVisible();
  await expect(page).toHaveURL(/#word=1:1:3$/);
});

for (const [name, size] of Object.entries({ phone, tablet }))
  test(`the topic list stays where it was: after Back and a reload on a ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await loadStudy(page);
    await openPracticeGrammar(page);
    const row = page.locator('.topic-item').nth(16);
    await row.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const top = () => row.evaluate((element) => Math.round(element.getBoundingClientRect().top));
    const before = await top();
    /** Stays there: the browser would bring back a place of its own a moment later. */
    const expectSamePlace = async () => {
      await expect(row).toBeVisible();
      await page.waitForTimeout(300);
      expect(Math.abs((await top()) - before)).toBeLessThan(3);
    };

    await row.locator('.topic-start').click();
    await expect(quiz(page)).toBeVisible();
    await backButton(page).click();
    await expectSamePlace();
    await row.locator('.topic-start').click();
    await expect(quiz(page)).toBeVisible();
    await page.goBack();
    await expectSamePlace();
    await row.locator('button').last().click();
    await expect(topicDialog(page)).toBeVisible();
    await page.goBack();
    await expectSamePlace();
    await page.reload();
    await expectSamePlace();

    // A quiz begins again, at its top.
    await row.locator('.topic-start').click();
    await expect(quiz(page)).toBeVisible();
    await page.reload();
    await expect(quiz(page)).toBeVisible();
    await expect(backButton(page)).toBeInViewport({ ratio: 1 });
  });

test('Back from a quiz opened in a topic dialog returns to the dialog, then to the list', async ({
  page,
}) => {
  await loadStudy(page);
  await openPracticeGrammar(page);
  const open = page.locator('.topic-item').first().locator('.topic-open');
  await open.click();
  await expect(topicDialog(page)).toBeVisible();
  const title = (await topicDialog(page).locator('.topic-english').textContent())!;
  const close = topicDialog(page).getByRole('button', { name: 'Close', exact: true });
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Browser Back closes the dialog like its Close button.
  await page.goBack();
  await expect(topicDialog(page)).toHaveCount(0);
  await expect(open).toBeFocused();

  // Dialog → quiz → browser Back → dialog → in-app Back → dialog → Close → list.
  await open.click();
  await practiseTopic(page);
  await expect(topicDialog(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: title, exact: true })).toBeVisible();
  await page.goBack();
  await expect(topicDialog(page).locator('.topic-english')).toHaveText(title);
  await practiseTopic(page);
  await expect(quiz(page)).toBeVisible();
  await backButton(page).click();
  await expect(topicDialog(page).locator('.topic-english')).toHaveText(title);
  await close.click();
  await expect(topicDialog(page)).toHaveCount(0);
  await expect(topicList(page)).toBeVisible();
  await expect(quiz(page)).toHaveCount(0);
});

test('the Urdu interface shows واپس with a right-pointing arrow and the same Back', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('quran-grammar.ui-language', 'ur'));
  await page.setViewportSize(phone);
  await loadStudy(page);
  await openPracticeGrammar(page, 'گرامر کی مشق');
  await page.locator('[data-practice="fatihah"]').click();
  const back = backButton(page, 'واپس');
  await expect(back).toBeInViewport();
  await expect(back).toHaveAttribute('dir', 'rtl');
  await expect(back.locator('svg')).toHaveClass(/arrow-right/);
  // In RTL the button sits at the right edge.
  const box = (await back.boundingBox())!;
  expect(phone.width - (box.x + box.width)).toBeLessThan(40);
  await back.click();
  await expect(quiz(page)).toHaveCount(0);
  await page.locator('[data-practice="fatihah"]').click();
  await page.goBack();
  await expect(quiz(page)).toHaveCount(0);
  await expect(page.locator('[data-practice="fatihah"]')).toBeVisible();
});

test('Back closes a word on a phone, and the reader goes on from there', async ({ page }) => {
  await page.setViewportSize(phone);
  await loadStudy(page);
  // Nothing is marked before the reader has opened a word.
  await expect(text(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await word(page, '1:2:2').click();
  await expect(place(page)).toHaveText('Ayah 2 · Word 2');
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(word(page, '1:2:2')).toBeFocused();
  await expect(word(page, '1:2:2')).toHaveAttribute('aria-pressed', 'true');
  // The address is that of the place, so a reload does not open the word again.
  await expect(page).toHaveURL(/#surah=1&ayah=2$/);
  await page.goForward();
  await expect(place(page)).toHaveText('Ayah 2 · Word 2');

  // Other words in the sheet are no steps of their own: one Back closes it.
  await sheet(page).getByRole('button', { name: 'Next word', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Next word', exact: true }).click();
  await expect(place(page)).toHaveText('Ayah 2 · Word 4');
  await closeSheet(page);
  await expect(sheet(page)).toHaveCount(0);
  await expect(word(page, '1:2:4')).toBeFocused();
  for (const id of ['1:4:1', '1:4:2']) {
    await word(page, id).click();
    await expect(sheet(page)).toBeVisible();
    if (id === '1:4:1') await page.keyboard.press('Escape');
    else await page.mouse.click(200, 20);
    await expect(sheet(page)).toHaveCount(0);
    await expect(word(page, id)).toBeFocused();
  }
});

test('a double tap does one thing only', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: phone, hasTouch: true });
  const page = await context.newPage();
  await loadStudy(page);
  await page.evaluate(() => document.fonts.ready);
  /** Two taps at one place: the second one meets what the first has uncovered. */
  const tapTwice = async (box: { x: number; y: number; width: number; height: number } | null) => {
    const [x, y] = [box!.x + box!.width / 2, box!.y + box!.height / 2];
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(120);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(400);
  };
  await word(page, '1:2:2').scrollIntoViewIfNeeded();
  await tapTwice(await word(page, '1:2:2').boundingBox());
  await expect(place(page)).toHaveText('Ayah 2 · Word 2');
  await tapTwice(await sheet(page).locator('.close-detail').boundingBox());
  await expect(sheet(page)).toHaveCount(0);
  // The logo, which leads to Study, is under the Back button of a quiz.
  await openPracticeGrammar(page);
  await page.locator('[data-practice="fatihah"]').click();
  await page.waitForTimeout(500);
  await tapTwice(await backButton(page).boundingBox());
  await expect(topicList(page)).toBeVisible();
  // In a low window "Next question" comes to where "Check answer" was.
  await page.setViewportSize({ width: 360, height: 640 });
  await page.locator('[data-practice="fatihah"]').click();
  await quiz(page).locator('[data-answer]').first().click();
  await page.waitForTimeout(600);
  await tapTwice(
    await quiz(page).getByRole('button', { name: 'Check answer', exact: true }).boundingBox(),
  );
  await expect(quiz(page).locator('.practice-feedback')).toBeVisible();
  await expect(quiz(page).locator('.practice-count')).toHaveText('Question 1 of 3');
  await context.close();
});

test('a word of an example returns to that example, and Study to its old place', async ({
  page,
}) => {
  await page.setViewportSize(phone);
  await loadStudy(page);
  await word(page, '1:3:1').click();
  await closeSheet(page);
  await expect(page).toHaveURL(/#surah=1&ayah=3$/);
  const saved = () => page.evaluate(() => localStorage.getItem('quran-grammar.reading-place'));
  await expect.poll(saved).toBe('surah=1&ayah=3');

  await openPracticeGrammar(page);
  await page.locator('.topic-item').first().locator('.topic-open').click();
  // By the sheet's Close button, by Escape, and by Back after a reload.
  for (const leave of ['close', 'escape', 'reload'] as const) {
    const id = await openExample(page, 4);
    await expect(sheet(page)).toBeVisible();
    if (leave === 'close') {
      // An example is not where the reader has stopped.
      await page.waitForTimeout(1000);
      expect(await saved()).toBe('surah=1&ayah=3');
      await closeSheet(page);
    } else if (leave === 'escape') await page.keyboard.press('Escape');
    else {
      await page.reload();
      await expect(sheet(page)).toBeVisible();
      await page.goBack();
    }
    await expect(sheet(page)).toHaveCount(0);
    await expect(example(page).nth(4)).toBeInViewport();
    await expect(page.locator(`[data-example="${id}"] button`)).toBeFocused();
    await expect(page).toHaveURL(/#surah=1&ayah=3$/);
  }
  await page.goBack();
  await expect(topicDialog(page)).toHaveCount(0);
  await expect(topicList(page)).toBeVisible();

  await tab(page, 'Study');
  await expect(page.locator('#ayah-3')).toBeInViewport();
  await page.waitForTimeout(300);
  await expect(sheet(page)).toHaveCount(0);

  // Another word through the address: the sheet stays open and shows that word.
  await word(page, '1:4:1').click();
  await expect(place(page)).toHaveText('Ayah 4 · Word 1');
  await page.evaluate(() => (location.hash = '#word=1:3:1'));
  await expect(place(page)).toHaveText('Ayah 3 · Word 1');
  await page.waitForTimeout(300);
  await expect(sheet(page)).toBeVisible();
});

/** How far the page of the open word is scrolled. */
const scrolled = (page: Page) =>
  page.evaluate(() =>
    Math.round(
      [...document.querySelectorAll('.detail-scroll')].find(
        (element) => element.getClientRects().length > 0,
      )!.scrollTop,
    ),
  );

test('a word opens at the top of its page, and the address stays with it', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto('/#surah=36');
  await word(page, '36:2:1').click();
  await sheet(page)
    .locator('.detail-scroll')
    .evaluate((element) => element.scrollTo(0, 900));
  await closeSheet(page);
  for (const id of ['36:3:1', '36:3:1']) {
    await word(page, id).click();
    await expect(place(page)).toHaveText('Ayah 3 · Word 1');
    expect(await scrolled(page)).toBe(0);
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
  }
  // Forward, after the reader has gone on in the text: the word again, and the text at the word.
  await page.locator('#ayah-9').scrollIntoViewIfNeeded();
  await expect(page).toHaveURL(/#surah=36&ayah=[5-9]$/);
  await page.goForward();
  await expect(place(page)).toHaveText('Ayah 3 · Word 1');
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/#word=36%3A3%3A1$/);
  await page.reload();
  await expect(place(page)).toHaveText('Ayah 3 · Word 1');
  await closeSheet(page);
  await expect(word(page, '36:3:1')).toBeInViewport();
});

test('an address changed by hand keeps the place in the text for the way back', async ({
  page,
}) => {
  await page.setViewportSize(phone);
  await loadStudy(page);
  await page.evaluate(() => (location.hash = '#surah=36&ayah=12'));
  await expect(page.locator('#ayah-12')).toBeInViewport();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollBy(0, 450));
  const id = await page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>('#reading [data-word-id]')].find(
        (element) => element.getBoundingClientRect().top > 350,
      )!.dataset.wordId!,
  );
  const top = async () => Math.round((await word(page, id).boundingBox())!.y);
  const before = await top();
  await word(page, id).click();
  await expect(sheet(page)).toBeVisible();
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(Math.abs((await top()) - before)).toBeLessThan(3);
});

test('the list of the Back button names each screen', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium tells what is in the list.');
  await loadStudy(page);
  await openPracticeGrammar(page);
  await page.locator('.topic-item').first().locator('.topic-open').click();
  const title = await topicDialog(page).locator('.topic-english').textContent();
  await openExample(page, 0);
  await expect(sheet(page).or(page.locator('.word-detail'))).toBeVisible();
  const devtools = await context.newCDPSession(page);
  const { entries } = await devtools.send('Page.getNavigationHistory');
  const names = entries.slice(-3).map((entry) => entry.title.replace(' · Quran Grammar', ''));
  expect(names.slice(0, 2)).toEqual(['Practice Grammar', title]);
  expect(names[2]).not.toBe(title);
});

test('a topic opened from a word lies above its sheet, also after Back', async ({ page }) => {
  await page.setViewportSize(tablet);
  await loadStudy(page);
  const topicOnTop = () =>
    page.evaluate(
      () => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.topic-dialog'),
    );
  await word(page, '1:2:1').click();
  await sheet(page).locator('.grammar-rule').first().click();
  await expect(example(page).first()).toBeVisible();

  // A quiz hides the word; an example shows another one. Back leads to the topic each time.
  await practiseTopic(page);
  await expect(quiz(page)).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  await page.goBack();
  await expect(topicDialog(page)).toBeVisible();
  expect(await topicOnTop()).toBe(true);
  await openExample(page, (await example(page).count()) - 1);
  await expect(place(page)).not.toHaveText('Ayah 2 · Word 1');
  await page.goBack();
  await expect(topicDialog(page)).toBeVisible();
  await page.waitForTimeout(300);
  expect(await topicOnTop()).toBe(true);

  // Closed, it leaves the word it was opened from.
  await topicDialog(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(topicDialog(page)).toHaveCount(0);
  await expect(place(page)).toHaveText('Ayah 2 · Word 1');
});

test('beside the word panel, Back leads from an example to its topic, and to the word before', async ({
  page,
}) => {
  await loadStudy(page);
  const back = page.locator('.word-detail').getByRole('button', { name: 'Back', exact: true });
  await word(page, '1:3:1').click();
  await expect(back).toHaveCount(0);
  await page.locator('.word-detail .grammar-rule').first().click();
  const id = await openExample(page, (await example(page).count()) - 1);
  await expect(word(page, id)).toHaveAttribute('aria-pressed', 'true');
  await expect(word(page, id)).toBeInViewport();
  await back.click();
  await expect(page.locator(`[data-example="${id}"] button`)).toBeFocused();
  await topicDialog(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(word(page, '1:3:1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/#word=1%3A3%3A1$/);
  await expect(back).toHaveCount(0);
});

for (const [name, size] of [
  ['in the sheet', phone],
  ['beside the text', { width: 1280, height: 800 }],
] as const)
  test(`the word ${name} is there again after an example, as far as it was read`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/#surah=36');
    await word(page, '36:2:1').click();
    if (size !== phone) {
      // The reader goes on in the text: now the address names another ayah than that of the word.
      await page.locator('#ayah-9').scrollIntoViewIfNeeded();
      await expect(page).toHaveURL(/#surah=36&ayah=[5-9]$/);
    }
    const address = page.url();
    const location = page.locator('.word-location:visible');
    const rule = page.locator('.grammar-rule:visible').first();
    await rule.scrollIntoViewIfNeeded();
    const read = await scrolled(page);
    expect(read).toBeGreaterThan(300);
    await rule.click();
    const examples = await example(page).evaluateAll((list) =>
      list.map((element) => element.dataset.example!),
    );
    await openExample(
      page,
      examples.findIndex((id) => !id.startsWith('36:')),
    );
    await expect(location).not.toHaveText('Ayah 2 · Word 1');
    expect(await scrolled(page)).toBe(0);
    await expect(page.locator('.detail-topline:visible')).not.toHaveClass(/scrolled/);
    await page.goBack();
    // On a phone the topic is a screen of its own.
    await topicDialog(page)
      .getByRole('button', { name: /^(Back|Close)$/ })
      .click();
    await expect(location).toHaveText('Ayah 2 · Word 1');
    await page.waitForTimeout(300);
    expect(Math.abs((await scrolled(page)) - read)).toBeLessThan(2);
    // Its heading is out of view: the bar shows the word.
    await expect(page.locator('.detail-topline:visible')).toHaveClass(/scrolled/);
    expect(page.url()).toBe(address);
  });

for (const [name, size] of [
  ['a phone', phone],
  ['a desktop', { width: 1440, height: 900 }],
] as const) {
  test(`a quiz waits while the word of a question is open on ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await loadStudy(page);
    const count = quiz(page).locator('.practice-count');
    const answer = (id: string) => quiz(page).locator(`[data-answer="${id}"]`);
    const press = (label: string) =>
      quiz(page).getByRole('button', { name: label, exact: true }).click();
    const stored = () =>
      page.evaluate(() => {
        // The place in Study is saved after a moment.
        const { 'quran-grammar.reading-place': _place, ...rest } = { ...localStorage };
        return JSON.stringify([rest, { ...sessionStorage }]);
      });
    const before = await stored();
    await openPracticeGrammar(page);
    await page.locator('[data-practice="fatihah"]').click();
    await answer('1:5:2').click();
    await press('Check answer');
    const order = await quiz(page).locator('[data-answer]').allTextContents();

    // The word, and back: the checked answer is still there, and so is the order of the options.
    await press('Word study');
    await expect(quiz(page)).toBeHidden();
    if (size.width < 1024) await closeSheet(page);
    else await page.locator('.word-detail').getByRole('button', { name: 'Back' }).click();
    await expect(count).toHaveText('Question 1 of 3');
    await expect(answer('1:5:2')).toHaveClass(/correct/);
    await expect(quiz(page).locator('.practice-feedback')).toBeVisible();
    expect(await quiz(page).locator('[data-answer]').allTextContents()).toEqual(order);
    // Kept in memory only: the privacy policy says that answers are not saved.
    expect(await stored()).toBe(before);
    await press('Next question');
    await answer('imperative').click();
    await press('Check answer');
    await press('Next question');
    await answer('abd').click();
    await press('Check answer');
    await press('See result');
    await expect(quiz(page).getByRole('status')).toContainText('Correct answers: 3 / 3');

    // A quiz that was left with Back starts again. A reload stays in the quiz.
    await backButton(page).click();
    await page.locator('[data-practice="fatihah"]').click();
    await expect(count).toHaveText('Question 1 of 3');
    await expect(quiz(page).locator('[aria-pressed="true"]')).toHaveCount(0);
    await page.reload();
    await expect(count).toHaveText('Question 1 of 3');
    await backButton(page).click();
    await expect(topicList(page)).toBeVisible();
  });
}

test('the page keeps working when the browser refuses more history changes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await loadStudy(page);
  // Safari: more than 100 changes in 30 seconds throw a SecurityError.
  await page.evaluate(() => {
    const { pushState, replaceState } = history;
    const refuse = () => {
      throw new DOMException('Attempt to use history more than 100 times', 'SecurityError');
    };
    Object.assign(history, { pushState: refuse, replaceState: refuse });
    window.addEventListener('allow', () => Object.assign(history, { pushState, replaceState }));
  });
  await openPracticeGrammar(page);
  await page.locator('[data-practice="fatihah"]').click();
  await backButton(page).click();
  await expect(topicList(page)).toBeVisible();
  await tab(page, 'Study');
  await word(page, '1:1:1').click();
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowLeft');
  await expect(word(page, '1:1:4')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).not.toHaveURL(/word=/);
  // The address follows as soon as the browser takes it.
  await page.evaluate(() => window.dispatchEvent(new Event('allow')));
  await expect(page).toHaveURL(/word=1%3A1%3A4$/);
  expect(errors).toEqual([]);
});
