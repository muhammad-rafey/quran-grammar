import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  defaultFontIds,
  fontsForRole,
  quranText,
  readingFonts,
  type ReadingFont,
} from '../packages/core/src/fonts';

// Every test receives a new browser context; reloads within a test retain its preferences.
test.use({ storageState: { cookies: [], origins: [] } });

const keys = { quran: 'quran-grammar.quran-font', urdu: 'quran-grammar.urdu-font' } as const;
const byId = (id: string) => readingFonts.find((font) => font.id === id)!;
const defaults = { quran: byId(defaultFontIds.quran), urdu: byId(defaultFontIds.urdu) };
const alternate = (role: 'quran' | 'urdu') =>
  fontsForRole(role).find((font) => font.id !== defaultFontIds[role]) ?? defaults[role];

const nav = (page: Page, name: string) =>
  page.locator('.bottom-nav').getByRole('button', { name, exact: true }).click();
const fontGroup = (page: Page, name: string) => page.getByRole('radiogroup', { name, exact: true });

async function loadStudy(page: Page, hash = '') {
  await page.goto(`/${hash}`);
  await expect(page.locator('.quran-word')).toHaveCount(29);
  await page.evaluate(() => document.fonts.ready);
}

/** The computed font stack starts with the font's registry family. */
async function expectFamily(locator: Locator, font: ReadingFont) {
  await expect(locator).toHaveCSS('font-family', new RegExp(`^["']?${font.family}["']?,`));
}

async function chooseFont(page: Page, role: 'quran' | 'urdu', font: ReadingFont) {
  const group = fontGroup(page, role === 'quran' ? 'Quran font' : 'Urdu font');
  await group.getByRole('radio', { name: font.label, exact: true }).check();
  await expect(group.getByRole('radio', { name: font.label, exact: true })).toBeChecked();
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('Quran and Urdu fonts are chosen in Settings, applied everywhere and persisted', async ({
  page,
}) => {
  await loadStudy(page);
  // The first word's data: an IndoPak font previews its IndoPak text when the data has one.
  const firstWord = (
    (await (await page.request.get('/api/v1/surahs/1')).json()) as {
      words: { arabic: string; arabicIndoPak?: string }[];
    }
  ).words[0]!;
  const translation = (await page.locator('.ayah-translation').first().textContent())!;
  const detail = page.locator('.word-detail');
  const explanation = detail.locator('.root-meaning p').first();

  // Amiri Quran for the Quran and Naskh for all Urdu, as in the phone apps.
  await expectFamily(page.locator('.quran-word .arabic').first(), defaults.quran);
  await expectFamily(detail.locator('#detail-title'), defaults.quran);
  await expectFamily(explanation, defaults.urdu);
  await expectFamily(page.locator('.word-meaning').first(), defaults.urdu);

  await nav(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Fonts', exact: true })).toBeVisible();
  for (const role of ['quran', 'urdu'] as const) {
    const group = fontGroup(page, role === 'quran' ? 'Quran font' : 'Urdu font');
    await expect(group.getByRole('radio')).toHaveCount(fontsForRole(role).length);
    await expect(group.getByRole('radio', { name: defaults[role].label, exact: true })).toBeChecked();
    for (const font of fontsForRole(role)) {
      if (font.webDownloadMB && font.id !== defaults[role].id) {
        // A large font is only downloaded once chosen: its option says so instead of a preview.
        const option = page.locator(`.font-option[data-option="${font.id}"]`);
        await expect(option.locator('.font-preview-text')).toHaveCount(0);
        await expect(option).toContainText(`${font.webDownloadMB} MB`);
        expect(
          await page.evaluate(
            (file) => performance.getEntriesByType('resource').some((entry) => entry.name.endsWith(file)),
            font.webFile!,
          ),
        ).toBe(false);
        continue;
      }
      // Each option previews the current chapter's first ayah in its own font.
      const preview = page.locator(`.font-option[data-option="${font.id}"] .font-preview-text`);
      await expect(preview).toContainText(
        role === 'quran' ? quranText(firstWord, font) : translation.slice(0, 12),
      );
      await expectFamily(preview, font);
      if (font.coverageNote)
        await expect(page.locator(`.font-option[data-option="${font.id}"]`)).toContainText(
          font.coverageNote,
        );
    }
  }

  const quran = alternate('quran');
  const urdu = alternate('urdu');
  await chooseFont(page, 'quran', quran);
  await chooseFont(page, 'urdu', urdu);
  await nav(page, 'Study');
  await expectFamily(page.locator('.quran-word .arabic').first(), quran);
  await expectFamily(detail.locator('#detail-title'), quran);
  await expectFamily(explanation, urdu);
  await expectFamily(page.locator('.ayah-translation').first(), urdu);
  await expectFamily(page.locator('.word-meaning').first(), urdu);
  // Roots and headwords are Arabic: they follow the Quran font.
  await expectFamily(detail.locator('.root-letters'), quran);
  await expectFamily(detail.locator('.lemma'), quran);

  // Plain (continuous) text uses the chosen Quran font too.
  await nav(page, 'Settings');
  await page.getByRole('switch', { name: /Word-by-word grammar/ }).uncheck();
  await nav(page, 'Study');
  await expectFamily(page.locator('.ayah-text').first(), quran);
  await expectFamily(page.locator('.plain-ayah .ayah-translation').first(), urdu);
  await nav(page, 'Settings');
  await page.getByRole('switch', { name: /Word-by-word grammar/ }).check();

  // Preferences persist across reloads.
  // (Re-checking an already selected default stores nothing, which also resolves to the default.)
  const stored = await page.evaluate(
    (k) => [localStorage.getItem(k.quran), localStorage.getItem(k.urdu)],
    keys,
  );
  expect(stored).toEqual([
    quran.id === defaults.quran.id ? stored[0] : quran.id,
    urdu.id === defaults.urdu.id ? stored[1] : urdu.id,
  ]);
  await loadStudy(page);
  await expectFamily(page.locator('.quran-word .arabic').first(), quran);
  await expectFamily(explanation, urdu);
  await nav(page, 'Settings');
  await expect(
    fontGroup(page, 'Quran font').getByRole('radio', { name: quran.label, exact: true }),
  ).toBeChecked();

  // The radio groups are keyboard operable and follow the Urdu interface.
  const urduGroup = fontGroup(page, 'Urdu font');
  await urduGroup.getByRole('radio', { checked: true }).focus();
  await page.keyboard.press('ArrowDown');
  const urduFonts = fontsForRole('urdu');
  const next = urduFonts[(urduFonts.findIndex((font) => font.id === urdu.id) + 1) % urduFonts.length];
  await expect(urduGroup.getByRole('radio', { name: next.label, exact: true })).toBeChecked();
  await expect(urduGroup.getByRole('radio', { name: next.label, exact: true })).toBeFocused();
  await page.locator('.settings-view').getByRole('button', { name: 'اردو', exact: true }).click();
  await expect(
    fontGroup(page, 'اردو فونٹ').getByRole('radio', { name: next.labelUrdu, exact: true }),
  ).toBeChecked();
});

test('invalid saved fonts fall back to the defaults', async ({ page }) => {
  await page.addInitScript((k) => {
    localStorage.setItem(k.quran, 'missing-font');
    localStorage.setItem(k.urdu, 'amiri-quran');
  }, keys);
  await loadStudy(page);
  await expectFamily(page.locator('.quran-word .arabic').first(), defaults.quran);
  await expectFamily(page.locator('.word-detail .root-meaning p').first(), defaults.urdu);
});

test('every registry font file loads when selected', async ({ page }) => {
  await loadStudy(page);
  await nav(page, 'Settings');
  for (const font of readingFonts) {
    await chooseFont(page, font.role, font);
    await expect
      .poll(
        () =>
          page.evaluate(async (family) => {
            await document.fonts.load(`16px "${family}"`).catch(() => undefined);
            const faces = [...document.fonts].filter(
              (face) => face.family.replace(/["']/g, '') === family,
            );
            return faces.length > 0 && faces.every((face) => face.status === 'loaded');
          }, font.family),
        { message: `${font.family} (${font.file}) loads` },
      )
      .toBe(true);
    expect(await page.evaluate((family) => document.fonts.check(`16px "${family}"`), font.family)).toBe(
      true,
    );
  }
});

/**
 * Al-Fatihah in IndoPak orthography: Quran.com word field text_indopak (bidi controls and
 * zero-width spaces removed), injected into the API response until the lessons carry it.
 */
const fatihahIndoPak: Readonly<Record<string, string>> = {
  '1:1:1': 'بِسۡمِ',
  '1:1:2': 'اللهِ',
  '1:1:3': 'الرَّحۡمٰنِ',
  '1:1:4': 'الرَّحِيۡمِ',
  '1:2:1': 'اَلۡحَمۡدُ',
  '1:2:2': 'لِلّٰهِ',
  '1:2:3': 'رَبِّ',
  '1:2:4': 'الۡعٰلَمِيۡنَۙ',
  '1:3:1': 'الرَّحۡمٰنِ',
  '1:3:2': 'الرَّحِيۡمِۙ',
  '1:4:1': 'مٰلِكِ',
  '1:4:2': 'يَوۡمِ',
  '1:4:3': 'الدِّيۡنِؕ',
  '1:5:1': 'اِيَّاكَ',
  '1:5:2': 'نَعۡبُدُ',
  '1:5:3': 'وَاِيَّاكَ',
  '1:5:4': 'نَسۡتَعِيۡنُؕ',
  '1:6:1': 'اِهۡدِنَا',
  '1:6:2': 'الصِّرَاطَ',
  '1:6:3': 'الۡمُسۡتَقِيۡمَۙ',
  '1:7:1': 'صِرَاطَ',
  '1:7:2': 'الَّذِيۡنَ',
  '1:7:3': 'اَنۡعَمۡتَ',
  '1:7:4': 'عَلَيۡهِمۡ ۙ',
  '1:7:5': 'غَيۡرِ',
  '1:7:6': 'الۡمَغۡضُوۡبِ',
  '1:7:7': 'عَلَيۡهِمۡ',
  '1:7:8': 'وَلَا',
  '1:7:9': 'الضَّآلِّيۡنَ',
};

test('an IndoPak font shows the IndoPak text; Uthmani fonts keep the stored text', async ({
  page,
}) => {
  await page.route('**/api/v1/surahs/1', async (route) => {
    const response = await route.fetch();
    const study = (await response.json()) as { words: { id: string; arabicIndoPak?: string }[] };
    for (const word of study.words) word.arabicIndoPak = fatihahIndoPak[word.id];
    await route.fulfill({ response, json: study });
  });
  await page.addInitScript((key) => localStorage.setItem(key, 'al-qalam-quran-majeed'), keys.quran);
  await loadStudy(page);
  const indoPak = Object.values(fatihahIndoPak);
  const words = page.locator('.quran-word .arabic');
  await expect(words).toHaveText(indoPak);
  // No Madani alif wasla (U+0671) anywhere in the Quranic text.
  for (const text of await words.allTextContents()) expect(text).not.toContain('\u0671');
  await expect(page.locator('.word-detail #detail-title')).toHaveText(indoPak[0]!);
  await expect(page.locator('.quran-word').first()).toHaveAccessibleName(
    new RegExp(`^${indoPak[0]}`),
  );

  await nav(page, 'Settings');
  const preview = (id: string) =>
    page.locator(`.font-option[data-option="${id}"] .font-preview-text`);
  await expect(preview('al-qalam-quran-majeed')).toContainText(indoPak.slice(0, 4).join(' '));
  await expect(preview(defaultFontIds.quran)).toContainText('\u0671');
  // Plain (continuous) text follows the font too.
  await page.getByRole('switch', { name: /Word-by-word grammar/ }).uncheck();
  await nav(page, 'Study');
  await expect(page.locator('.plain-word')).toHaveText(indoPak);

  // Switching to an Uthmani font restores the stored (Uthmani) text.
  await nav(page, 'Settings');
  await chooseFont(page, 'quran', defaults.quran);
  await nav(page, 'Study');
  await expect(page.locator('.plain-word').nth(4)).toHaveText(/^\u0671/);
});

test('an IndoPak font shows IndoPak text in topic examples and practice options', async ({
  page,
}) => {
  await page.addInitScript((key) => localStorage.setItem(key, 'al-qalam-quran-majeed'), keys.quran);
  await loadStudy(page);
  const topic = (await (await page.request.get('/api/v1/topics/genitive')).json()) as {
    examples: { wordId: string; wordArabicIndoPak: string; ayahArabic: string }[];
    quranicExamples: { wordId: string; wordArabicIndoPak: string; ayahArabic: string }[];
  };
  expect(topic.examples.length).toBeGreaterThan(0);
  expect(topic.quranicExamples.length).toBeGreaterThan(0);
  // The stored (Uthmani) text of these examples has alif wasla; the IndoPak text has none.
  expect(
    [...topic.examples, ...topic.quranicExamples].some((example) =>
      example.ayahArabic.includes('\u0671'),
    ),
  ).toBe(true);

  await page.locator('.word-detail .grammar-rule[data-rule="genitive"]').click();
  const dialog = page.locator('dialog.topic-dialog[open]');
  const examples = [...topic.examples, ...topic.quranicExamples];
  await expect(dialog.locator('.topic-example')).toHaveCount(examples.length);
  await expect(dialog.locator('.topic-more .topic-example')).toHaveCount(
    topic.quranicExamples.length,
  );
  await expectFamily(dialog.locator('.marked-ayah').first(), byId('al-qalam-quran-majeed'));
  // Each example names its word and highlights it inside the IndoPak ayah.
  const exampleWords = examples.map((example) => example.wordArabicIndoPak);
  await expect(dialog.locator('.topic-example mark')).toHaveText(exampleWords);
  await expect(dialog.locator('.topic-example-head .arabic')).toHaveText(exampleWords);
  for (const text of await dialog.locator('.topic-example .arabic').allTextContents())
    expect(text).not.toContain('\u0671');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  // Practice: Quranic word options use the IndoPak text (Al-Fatihah: ٱلْحَمْدُ → اَلۡحَمۡدُ).
  await nav(page, 'Practice Grammar');
  await page.locator('[data-practice="fatihah"]').click();
  const fatihah = (await (await page.request.get('/api/v1/surahs/1')).json()) as {
    words: { id: string; arabicIndoPak: string }[];
  };
  const indoPak = (id: string) => fatihah.words.find((word) => word.id === id)!.arabicIndoPak;
  const options = page.locator('.practice-option[lang="ar"]');
  await expect(options).toHaveCount(3);
  // In any order: it is another one each time.
  expect((await options.allTextContents()).sort()).toEqual(
    ['1:2:1', '1:5:2', '1:5:1'].map(indoPak).sort(),
  );
  for (const text of await options.allTextContents()) expect(text).not.toContain('\u0671');
  await expectFamily(options.first().locator('.arabic'), byId('al-qalam-quran-majeed'));
  await page.locator('.quiz-bar').getByRole('button').click();

  // An Uthmani font keeps the stored text in both places.
  await nav(page, 'Settings');
  await chooseFont(page, 'quran', defaults.quran);
  await nav(page, 'Practice Grammar');
  await page.locator('[data-practice="fatihah"]').click();
  await expect(options.filter({ hasText: /^\u0671/ })).toHaveCount(1);
});

for (const width of [390, 1280]) {
  test(`fonts never cause horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await loadStudy(page);
    for (const quran of fontsForRole('quran')) {
      await nav(page, 'Settings');
      await chooseFont(page, 'quran', quran);
      await chooseFont(page, 'urdu', alternate('urdu'));
      await expectNoOverflow(page);
      await nav(page, 'Study');
      await expectFamily(page.locator('.quran-word .arabic').first(), quran);
      await page.evaluate(() => document.fonts.ready);
      await expectNoOverflow(page);
    }
  });
}

/** Family and size of the Urdu learning text in the word panel, topic dialog, topic list and quiz. */
async function measureUrduText(page: Page) {
  const seen = new Map<string, { family: string; size: number }>();
  const measure = async (...selectors: string[]) => {
    for (const selector of selectors)
      seen.set(
        selector,
        await page
          .locator(selector)
          .first()
          .evaluate((node) => {
            const style = getComputedStyle(node);
            return { family: style.fontFamily, size: parseFloat(style.fontSize) };
          }),
      );
  };
  await loadStudy(page);
  await page.locator('[data-word-id="1:5:4"]').click();
  await measure('.root-meaning .muted-note', '.baab-title', '.segment-explanation strong');
  await measure('.segment-explanation span', '.dictionary-note', '.grammar-rule');
  await page.locator('.grammar-rule').first().click();
  await expect(page.locator('.topic-text p').first()).toBeVisible();
  await measure('#topic-title', '.topic-summary-lead', '.topic-text p', '.topic-points li');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.topic-dialog')).toHaveCount(0);
  if (await page.locator('.word-sheet[open]').count()) await page.keyboard.press('Escape');
  await nav(page, 'Practice Grammar');
  await expect(page.locator('.topic-summary').first()).toBeVisible();
  await measure('.topic-start strong', '.topic-summary');
  await page.locator('[data-practice="genitive"]').click();
  await page.locator('[data-answer]').first().click();
  await page.getByRole('button', { name: 'Check answer', exact: true }).click();
  await measure('.practice-prompt', '.practice-option[lang="ur"]', '.practice-feedback p');
  return seen;
}

for (const width of [390, 1440]) {
  test(`all Urdu learning text follows the chosen font and its size at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const lateef = byId('lateef');
    const before = await measureUrduText(page);
    await page.evaluate(([key, id]) => localStorage.setItem(key, id), [keys.urdu, lateef.id]);
    const after = await measureUrduText(page);
    for (const [selector, { family, size }] of after) {
      expect(family, selector).toMatch(new RegExp(`^["']?${lateef.family}["']?,`));
      expect(size / before.get(selector)!.size, selector).toBeCloseTo(lateef.scale, 2);
    }
  });
}

test('Urdu words never run together, whichever font is chosen', async ({ page }) => {
  await loadStudy(page);
  for (const font of fontsForRole('urdu')) {
    await page.evaluate(([key, id]) => localStorage.setItem(key!, id!), [keys.urdu, font.id]);
    await loadStudy(page);
    // Jameel's own kerning pulls these pairs together across the space.
    const gaps = await page
      .locator('.ayah-translation')
      .first()
      .evaluate(async (paragraph) => {
        const line = paragraph.appendChild(document.createElement('span'));
        line.style.cssText = 'position:absolute;white-space:nowrap';
        const width = async (text: string) => {
          line.textContent = text;
          await document.fonts.ready;
          return line.getBoundingClientRect().width;
        };
        const size = parseFloat(getComputedStyle(line).fontSize);
        const result: number[] = [];
        for (const pair of ['سورت منتخب', 'درست نہیں', 'الیہ نہیں', 'وجہ سمجھیں']) {
          const [first, second] = pair.split(' ');
          result.push(
            ((await width(pair)) - (await width(first!)) - (await width(second!))) / size,
          );
        }
        return result;
      });
    for (const gap of gaps) expect(gap, font.id).toBeGreaterThan(0.1);
  }
});

test('English subtitles keep their size, whichever Urdu font is chosen', async ({ page }) => {
  await page.addInitScript(
    ([key, id]) => {
      localStorage.setItem('quran-grammar.ui-language', 'ur');
      if (!localStorage.getItem(key!)) localStorage.setItem(key!, id!);
    },
    [keys.urdu, 'noto-nastaliq'],
  );
  for (const id of ['noto-nastaliq', 'jameel-noori-nastaleeq', 'noto-naskh']) {
    await page.goto('/');
    await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [keys.urdu, id]);
    await page.reload();
    await nav(page, 'گرامر کی مشق');
    await expect(page.locator('.topic-item .topic-english').first()).toHaveCSS('font-size', '14px');
  }
});

test('a pause sign that Al Qalam draws past its word has room inside the word card', async ({
  page,
}) => {
  await page.addInitScript((key) => localStorage.setItem(key, 'al-qalam-quran-majeed'), keys.quran);
  await loadStudy(page);
  const room = (id: string) =>
    page.locator(`[data-word-id="${id}"] .arabic`).evaluate((node) => {
      const style = getComputedStyle(node);
      return parseFloat(style.paddingInlineEnd) / parseFloat(style.fontSize);
    });
  // The last word of ayah 2 ends with a pause sign, its first word does not.
  expect(await room('1:2:4')).toBeGreaterThan(0.4);
  expect(await room('1:2:1')).toBe(0);
});

test('a pause sign at the end of a line stays in the column', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((key) => {
    localStorage.setItem(key, 'al-qalam-quran-majeed');
    localStorage.setItem('quran-grammar.text-size', '{"quran":1.75,"translation":1}');
    localStorage.setItem('quran-grammar.reading-layout', '{"grammar":false,"translation":true}');
  }, keys.quran);
  await page.goto('/#surah=2&ayah=2');
  await expectFamily(page.locator('#ayah-2 .ayah-text'), byId('al-qalam-quran-majeed'));
  // The ayahs of a long Surah are cut off at their edge.
  const rooms = await page.locator('#ayah-2, #ayah-3, #ayah-5, #ayah-7').evaluateAll((ayahs) =>
    ayahs.flatMap((ayah) =>
      [...ayah.querySelectorAll('.plain-word')]
        .filter((word) => /[\u0615\u06d6-\u06db]$/.test(word.textContent!))
        .map((word) => {
          const { fontSize, paddingInlineEnd } = getComputedStyle(word);
          const edge = ayah.getBoundingClientRect().left;
          return {
            room: parseFloat(paddingInlineEnd) / parseFloat(fontSize),
            inside: word.getBoundingClientRect().left >= edge,
          };
        }),
    ),
  );
  expect(rooms).toHaveLength(5);
  for (const { room, inside } of rooms) {
    expect(room).toBeGreaterThan(0.4);
    expect(inside).toBe(true);
  }
});

test('a chosen font stays on screen in the next visit', async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, 'scheherazade-new'), keys.quran);
  await loadStudy(page);
  // After half a second a font that has not arrived counts as late, and the default one is shown.
  await page.waitForTimeout(900);
  await expectFamily(page.locator('.quran-word .arabic').first(), byId('scheherazade-new'));
});

test('the word page shows Urdu remarks as Urdu, and headwords without a number', async ({
  page,
}) => {
  await page.goto('/#word=2%3A111%3A14');
  const present = page.locator('.verb-paradigm .present dd');
  await expect(present).toHaveText('مضارع مستعمل نہیں (فعلِ جامد)');
  await expectFamily(present, defaults.urdu);
  await expectFamily(page.locator('.verb-paradigm .past dd'), defaults.quran);
  await page.goto('/#word=2%3A43%3A6');
  await expect(page.locator('.word-detail .lemma')).toHaveText('مَع');
});

test('the number in an ayah ring keeps one face, whichever Quran font is chosen', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'quran-grammar.reading-layout',
      JSON.stringify({ grammar: false, translation: false }),
    ),
  );
  for (const font of fontsForRole('quran')) {
    await page.goto('/');
    await page.evaluate(([key, id]) => localStorage.setItem(key, id), [keys.quran, font.id]);
    await page.reload();
    await expectFamily(page.locator('.mushaf-text'), font);
    await expect(page.locator('.ayah-end').first()).toHaveCSS('font-family', /^["']?Naskh/);
  }
});

test('the Nastaliq fonts draw every Urdu text whole: «کیا» and quoted Quranic words', async ({
  page,
}) => {
  // Every screen with Urdu content, as text nodes of an element outside the Quranic text.
  const urduTexts = () =>
    page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const texts: string[] = [];
      while (walker.nextNode()) {
        const element = walker.currentNode.parentElement!;
        if (
          element.checkVisibility() &&
          element.closest('[lang="ur"]') &&
          !element.closest('.arabic')
        )
          texts.push(walker.currentNode.nodeValue!);
      }
      return texts;
    });
  const jameel = byId('jameel-noori-nastaleeq');
  await page.addInitScript(([key, id]) => localStorage.setItem(key!, id!), [keys.urdu, jameel.id]);
  // This note has «کیا» and «خَالِصَةٌۭ», whose last sign the font does not have.
  await page.goto('/#word=6%3A139%3A9');
  await expect(page.locator('.dictionary-note')).toContainText('خَالِصَةٌ', { timeout: 20_000 });
  const seen: string[] = await urduTexts();
  await page.locator('.grammar-rule').first().click();
  await expect(page.locator('.topic-text p').first()).toBeVisible();
  seen.push(...(await urduTexts()));
  await page.keyboard.press('Escape');
  await nav(page, 'Practice Grammar');
  await expect(page.locator('.topic-summary').first()).toBeVisible();
  seen.push(...(await urduTexts()));
  await page.locator('[data-practice="genitive"]').click();
  for (let question = 0; question < 3; question += 1) {
    await page.locator('[data-answer]').first().click();
    await page.getByRole('button', { name: 'Check answer', exact: true }).click();
    await expect(page.locator('.practice-feedback p')).toBeVisible();
    seen.push(...(await urduTexts()));
    await page.getByRole('button', { name: 'Next question', exact: true }).click();
  }
  // The font's ready-made «کیا» is blank on Apple devices; a joiner in it makes the font join letters.
  // (Not in «نیکیاں», where the letter before is joined to it: that shape is another one.)
  const unjoined = String.raw`(?:^|[^\p{L}\p{M}]|[ءآأؤإاٱدڈذرڑزژوۓے])\p{M}*`;
  const having = (word: string) =>
    seen.filter((text) => new RegExp(unjoined + word, 'u').test(text));
  expect(having('کی\u200dا').length).toBeGreaterThan(3);
  expect(having('کیا')).toEqual([]);
  // The Quranic text itself is never changed.
  await page.locator('.quiz-bar').getByRole('button').click();
  await nav(page, 'Study');
  const { words } = (await (await page.request.get('/api/v1/surahs/6')).json()) as {
    words: { arabic: string }[];
  };
  expect((await page.locator('.quran-word .arabic').allTextContents()).slice(0, 200)).toEqual(
    words.slice(0, 200).map((word) => word.arabic),
  );
});
