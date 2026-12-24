import { expect, test, type Page } from '@playwright/test';

// Reading aids: keyboard word stepping, sticky ayah context, deep-link scrolling and the word panel.
test.use({ storageState: { cookies: [], origins: [] } });

const word = (page: Page, id: string) => page.locator(`#reading [data-word-id="${id}"]`);
const panel = (page: Page) => page.locator('.word-detail');
const ayahChip = (page: Page) => page.getByRole('button', { name: /^Select ayah/ });
/** The word that the panel or sheet shows, e.g. "Ayah 2 · Word 1" → "36:2:1". */
async function shownWord(page: Page, surah: number) {
  const text = await page.locator('.word-location').textContent();
  const [, ayah, position] = /^Ayah (\d+) · Word (\d+)$/.exec(text!)!;
  return { id: `${surah}:${ayah}:${position}`, ayah: Number(ayah) };
}

async function open(page: Page, hash: string, words: number) {
  await page.goto(`/${hash}`);
  await expect(page.locator('.quran-word')).toHaveCount(words, { timeout: 20_000 });
}

test('arrow keys step through words in reading order and keep focus on the selected word', async ({
  page,
}) => {
  await open(page, '', 29);
  await word(page, '1:1:4').click();
  await expect(panel(page).locator('.word-location')).toHaveText('Ayah 1 · Word 4');
  // Quranic text runs right to left: ← is the next word, → the previous one.
  await page.keyboard.press('ArrowLeft');
  await expect(word(page, '1:2:1')).toHaveAttribute('aria-pressed', 'true');
  await expect(word(page, '1:2:1')).toBeFocused();
  await expect(ayahChip(page)).toHaveAttribute('data-ayah', '2');
  await expect(page).toHaveURL(/word=1%3A2%3A1/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(word(page, '1:1:3')).toHaveAttribute('aria-pressed', 'true');
  await expect(word(page, '1:1:3')).toBeFocused();
  // The first word stays put at the start of the chapter.
  await word(page, '1:1:1').click();
  await page.keyboard.press('ArrowRight');
  await expect(word(page, '1:1:1')).toHaveAttribute('aria-pressed', 'true');
  // Keys typed into a field or a picker dialog are left alone.
  await ayahChip(page).click();
  const search = page.getByRole('textbox', { name: 'Go to ayah number', exact: true });
  await search.fill('3');
  await search.press('ArrowLeft');
  await expect(word(page, '1:1:1')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  // The panel buttons advertise the shortcuts.
  await expect(panel(page).getByRole('button', { name: 'Next word', exact: true })).toHaveAttribute(
    'aria-keyshortcuts',
    'ArrowLeft',
  );
  await expect(
    panel(page).getByRole('button', { name: 'Previous word', exact: true }),
  ).toHaveAttribute('aria-keyshortcuts', 'ArrowRight');
});

test('Al-Baqarah: deep links scroll to the word, the toolbar stays in view and follows the ayah', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await open(page, '#word=2%3A100%3A3', 6116);
  await expect(word(page, '2:100:3')).toHaveAttribute('aria-pressed', 'true');
  await expect(word(page, '2:100:3')).toBeInViewport();
  await expect(ayahChip(page)).toHaveAttribute('data-ayah', '100');
  // Next in the side panel keeps the reading column on the selected word.
  for (let step = 0; step < 40; step += 1)
    await panel(page).getByRole('button', { name: 'Next word', exact: true }).click();
  const { id, ayah } = await shownWord(page, 2);
  await expect(word(page, id)).toHaveAttribute('aria-pressed', 'true');
  await expect(word(page, id)).toBeInViewport();
  // Scrolling away: the sticky toolbar stays on screen and names an ayah that is on screen.
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 6000);
  await expect(page.locator('.lesson-toolbar')).toBeInViewport();
  await expect
    .poll(async () => Number(await ayahChip(page).getAttribute('data-ayah')))
    .toBeGreaterThan(ayah);
  const shown = await ayahChip(page).getAttribute('data-ayah');
  await expect(page.locator(`#ayah-${shown}`)).toBeInViewport();
  // The word panel sits below the sticky toolbar, never under it.
  const toolbar = (await page.locator('.study-sticky').boundingBox())!;
  const detail = (await panel(page).boundingBox())!;
  expect(detail.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
  // Filters opened while scrolled stay in view.
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(page.locator('#filter-panel')).toBeInViewport();
});

test('a common root lists a few related words first, then all on request', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, '#word=2%3A7%3A2', 6116);
  const section = panel(page).locator('.detail-card', { hasText: 'Words with the same root' });
  const related = section.locator('[data-related-word]');
  await expect(related).toHaveCount(24);
  const heading = (await section.locator('h3').textContent())!;
  const total = Number(/^Words with the same root · (\d+)$/.exec(heading)![1]);
  expect(total).toBeGreaterThan(24);
  await section.getByRole('button', { name: `Show all · ${total}`, exact: true }).click();
  await expect(related).toHaveCount(total);
  // The button is gone: the keyboard goes on at the first word it added.
  await expect(related.nth(24)).toBeFocused();
  await panel(page).getByRole('button', { name: 'Next word', exact: true }).click();
  await expect(panel(page).locator('[data-related-word]')).not.toHaveCount(total);
});

test('the word panel has the order of the phone apps', async ({ page }) => {
  await open(page, '#word=1%3A5%3A2', 29);
  await expect(panel(page).locator('h3')).toHaveText([
    'Root meaning',
    'Verb form',
    'Word parts',
    'Word formation',
    'Sentence role',
    'Grammar rules',
  ]);
});

/** Distance from the toolbar down to an ayah, once the page has stopped scrolling. */
const gapBelowToolbar = (page: Page, ayah: number) =>
  page.evaluate(async (number) => {
    const gap = () =>
      Math.round(
        document.querySelector(`#ayah-${number}`)!.getBoundingClientRect().top -
          document.querySelector('.study-sticky')!.getBoundingClientRect().bottom,
      );
    let last = NaN;
    for (let still = 0; still < 10;) {
      await new Promise(requestAnimationFrame);
      const now = gap();
      still = now === last ? still + 1 : 0;
      last = now;
    }
    return last;
  }, ayah);

for (const width of [390, 1440]) {
  test(`Al-Baqarah: the ayah picker lands right below the toolbar with motion on at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // The other tests run with reduced motion, which hid a smooth scroll that ended elsewhere.
    // Measuring in every frame also makes Chromium drop the ayah it anchors to, as Safari does.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width, height: 900 });
    await open(page, '#surah=2', 6116);
    for (const ayah of [255, 20, 150]) {
      await ayahChip(page).click();
      await page.locator(`.ayah-grid [data-ayah="${ayah}"]`).click();
      const gap = await gapBelowToolbar(page, ayah);
      expect(gap, `ayah ${ayah}`).toBeGreaterThanOrEqual(0);
      expect(gap, `ayah ${ayah}`).toBeLessThanOrEqual(24);
      await expect(ayahChip(page)).toHaveAttribute('data-ayah', String(ayah));
    }
  });
}

test('closing the word sheet returns to the word it shows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '#surah=36', 725);
  const sheet = page.locator('dialog.word-sheet[open]');
  const steps = async (count: number) => {
    for (let step = 0; step < count; step += 1)
      await sheet.getByRole('button', { name: 'Next word', exact: true }).click();
  };
  const expectBackAt = async (id: string) => {
    await expect(sheet).toHaveCount(0);
    await expect(word(page, id)).toBeFocused();
    const box = (await word(page, id).boundingBox())!;
    const toolbar = (await page.locator('.study-sticky').boundingBox())!;
    const nav = (await page.locator('.bottom-nav').boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
    expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
    await expect(ayahChip(page)).toHaveAttribute('data-ayah', id.split(':')[1]!);
  };
  // The tapped word itself, with the Close button.
  await word(page, '36:1:1').click();
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expectBackAt('36:1:1');
  // Next words, with the Close button.
  await word(page, '36:1:1').click();
  await steps(25);
  const next = await shownWord(page, 36);
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expectBackAt(next.id);
  // A related word far down the chapter, with Escape.
  await word(page, '36:3:3').click();
  const related = sheet.locator('[data-related-word]').last();
  const id = (await related.getAttribute('data-related-word'))!;
  await related.click();
  await page.keyboard.press('Escape');
  await expectBackAt(id);
  // Next words again, with a tap above the sheet.
  await word(page, id).click();
  await steps(12);
  const last = await shownWord(page, 36);
  await page.mouse.click(195, 12);
  await expectBackAt(last.id);
});

for (const width of [390, 1440]) {
  test(`the ayah chip names the ayah below the open filters at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, '#surah=36', 725);
    await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(page.locator('#filter-panel')).toBeVisible();
    for (const ayah of [12, 40, 70]) {
      // This ayah ends just inside the filter panel, so the next one is the first to be seen.
      // Repeated: the toolbar sticks and the ayahs get their real height only after a scroll.
      await page.evaluate(async (number) => {
        for (let frame = 0; frame < 5; frame += 1) {
          const toolbar = document.querySelector('.study-sticky')!.getBoundingClientRect();
          const end = document.querySelector(`#ayah-${number}`)!.getBoundingClientRect().bottom;
          window.scrollBy({ top: end - toolbar.bottom + 20, behavior: 'instant' });
          await new Promise(requestAnimationFrame);
        }
      }, ayah);
      await expect(ayahChip(page)).toHaveAttribute('data-ayah', String(ayah + 1));
    }
  });
}

test('the next visit opens at the ayah where the reader stopped', async ({ page }) => {
  await open(page, '#surah=36', 725);
  await ayahChip(page).click();
  await page.locator('.ayah-grid [data-ayah="40"]').click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('quran-grammar.reading-place')))
    .toBe('surah=36&ayah=40');
  // Reading on: the address follows, so a reload opens there as well.
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 3000);
  const address = () => page.evaluate(() => location.hash.slice(1));
  await expect
    .poll(async () => Number(new URLSearchParams(await address()).get('ayah')))
    .toBeGreaterThan(40);
  const place = await address();
  await page.goto('about:blank');
  await open(page, '', 725);
  await expect(ayahChip(page)).toHaveAttribute(
    'data-ayah',
    new URLSearchParams(place).get('ayah')!,
  );
  // A link still names its own place.
  await open(page, '#word=1%3A5%3A2', 29);
  await expect(word(page, '1:5:2')).toHaveAttribute('aria-pressed', 'true');
});

/** How far the ayah begins below the toolbar. */
const below = (page: Page, ayah: number) =>
  page.evaluate((id) => {
    const toolbar = document.querySelector('.study-sticky')!.getBoundingClientRect().bottom;
    return document.getElementById(id)!.getClientRects()[0]!.top - toolbar;
  }, `ayah-${ayah}`);
const setLayout = (page: Page, grammar: boolean, translation: boolean) =>
  page.addInitScript((layout) => {
    if (!sessionStorage.getItem('set'))
      localStorage.setItem('quran-grammar.reading-layout', layout);
    sessionStorage.setItem('set', 'yes');
  }, JSON.stringify({ grammar, translation }));

for (const translation of [true, false]) {
  test(`plain text ${translation ? 'with' : 'without'} translation: each visit opens at the same ayah`, async ({
    page,
  }) => {
    await setLayout(page, false, translation);
    await page.goto('/#surah=36&ayah=40');
    for (let visit = 0; visit < 3; visit += 1) {
      await expect(page.locator('.plain-word')).toHaveCount(725);
      await expect.poll(async () => Math.abs((await below(page, 40)) - 25)).toBeLessThan(25);
      // The end of ayah 39 is still in view, as its margin or in the same line.
      await page.mouse.move(700, 500);
      await page.mouse.wheel(0, 30);
      await page.waitForTimeout(150);
      await page.mouse.wheel(0, -30);
      await page.waitForTimeout(1000);
      await expect(ayahChip(page)).toHaveAttribute('data-ayah', '40');
      expect(await page.evaluate(() => localStorage.getItem('quran-grammar.reading-place'))).toBe(
        'surah=36&ayah=40',
      );
      await page.goto('about:blank');
      await page.goto('/');
    }
  });
}

test('a change of the reading layout or the font keeps the ayah at the top', async ({ page }) => {
  await open(page, '#surah=2&ayah=255', 6116);
  const show = (name: string) =>
    page.locator('.bottom-nav').getByRole('button', { name, exact: true }).click();
  const changes = [
    'label:has([data-layout="grammar"])',
    'label:has([data-layout="translation"])',
    '[data-option="al-qalam-quran-majeed"]',
    'label:has([data-layout="grammar"])',
    '[data-text-size="quran"] [data-step="larger"]',
  ];
  for (const change of changes) {
    await show('Settings');
    await page.locator(change).click();
    await show('Study');
    await expect(ayahChip(page), change).toHaveAttribute('data-ayah', '255');
    await expect.poll(async () => Math.abs((await below(page, 255)) - 22), change).toBeLessThan(25);
  }
});

for (const grammar of [true, false]) {
  test(`the first jump into a long Surah knows the height of the ${grammar ? 'word blocks' : 'plain text'} before it`, async ({
    page,
  }) => {
    await setLayout(page, grammar, true);
    await page.addInitScript(() => {
      const heights: number[] = ((window as { heights?: number[] }).heights = []);
      const jump = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (options) {
        jump.call(this, options);
        if (this.id === 'ayah-255') heights.push(document.documentElement.scrollHeight);
      };
    });
    await page.goto('/#surah=2&ayah=255');
    await expect(ayahChip(page)).toHaveAttribute('data-ayah', '255');
    // With other placeholders the page got shorter after the jump, and for a frame showed its end.
    const heights = () => page.evaluate(() => (window as { heights?: number[] }).heights!);
    await expect.poll(async () => (await heights()).length).toBeGreaterThanOrEqual(5);
    const [first, ...others] = await heights();
    for (const height of others) expect(Math.abs(height - first!) / first!).toBeLessThan(0.03);
  });
}

test('fonts that arrive late do not push the ayah away', async ({ page }) => {
  await page.route('**/fonts/*', async (route) => {
    await new Promise((done) => setTimeout(done, 1200));
    await route.continue().catch(() => {});
  });
  await open(page, '#surah=2&ayah=255', 6116);
  await expect.poll(async () => Math.round(await below(page, 255))).toBe(12);
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  for (let look = 0; look < 5; look += 1) {
    await page.waitForTimeout(150);
    expect(Math.abs((await below(page, 255)) - 12)).toBeLessThan(3);
  }
});

test('late fonts bring a linked word to the middle again, but nobody who has gone on', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem(
      'quran-grammar.reading-layout',
      JSON.stringify({ grammar: false, translation: false }),
    );
  });
  let arrive = () => {};
  await page.route('**/fonts/*', async (route) => {
    await new Promise<void>((done) => {
      const others = arrive;
      arrive = () => {
        others();
        done();
      };
    });
    await route.continue().catch(() => {});
  });
  const target = page.locator('#reading [data-word-id="2:282:40"]');
  const middle = () =>
    target.evaluate((word) => {
      const { top, bottom } = word.getBoundingClientRect();
      return Math.round((top + bottom - innerHeight) / 2);
    });
  const lateFonts = async () => {
    arrive();
    await page.waitForFunction(() => document.fonts.status === 'loaded');
    await page.waitForTimeout(400);
  };
  const openLink = async () => {
    // Safari loads the fonts before it reports the page as loaded.
    await page.goto('about:blank');
    await page.goto('/#word=2:282:40', { waitUntil: 'commit' });
    await target.waitFor({ state: 'attached' });
    await expect.poll(async () => Math.abs(await middle())).toBeLessThan(150);
    await page.waitForTimeout(200);
  };
  await openLink();
  const before = await middle();
  await lateFonts();
  expect(Math.abs((await middle()) - before)).toBeLessThan(12);

  // With the scroll bar, which no event tells of.
  await openLink();
  await page.evaluate(() => window.scrollBy({ top: -4000, behavior: 'instant' }));
  await page.waitForTimeout(100);
  await lateFonts();
  expect(await middle()).toBeGreaterThan(1500);
});

test('each screen keeps its place in the page', async ({ page }) => {
  await open(page, '#surah=2&ayah=100', 6116);
  await expect(page.locator('#ayah-100')).toBeInViewport();
  const top = (id: string) =>
    page.evaluate((id) => Math.round(document.getElementById(id)!.getBoundingClientRect().top), id);
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(300);
  const ayah = await top('ayah-100');
  const show = (name: string) =>
    page.locator('.bottom-nav').getByRole('button', { name, exact: true }).click();
  await show('Settings');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.mouse.wheel(0, 700);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(700);
  await show('Study');
  await page.waitForTimeout(200);
  expect(Math.abs((await top('ayah-100')) - ayah)).toBeLessThan(3);
  await show('Settings');
  expect(await page.evaluate(() => scrollY)).toBe(700);
});

test('a phone held sideways keeps the toolbar in view and leaves room for the text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await open(page, '#surah=2&ayah=255', 6116);
  const toolbar = page.locator('.lesson-toolbar');
  await expect(ayahChip(page)).toHaveAttribute('data-ayah', '255');
  await expect(toolbar).toBeInViewport({ ratio: 1 });
  expect((await toolbar.boundingBox())!.height).toBeLessThan(80);
  // The chip shows the whole number; the Surah's name gives way.
  const number = page.locator('.ayah-selector strong');
  expect(await number.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(
    true,
  );
});
