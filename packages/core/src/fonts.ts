/**
 * Selectable reading fonts, shared by web and native. Quranic Arabic and Urdu explanations each
 * have their own choice. Font files live in apps/web/public/fonts and apps/mobile/assets/fonts
 * (same file names, identical bytes; a font with a `webFile` is served compressed on the web), each
 * with its license or permission file; see THIRD_PARTY_NOTICES.md.
 * Web declares one @font-face per `family` in apps/web/src/fonts.css; native registers the files
 * with expo-font through apps/mobile/src/theme/font-assets.ts. A `family` always maps to one file,
 * so a file offered for both roles (Noto Naskh Arabic, Scheherazade New) is one face with two
 * registry entries.
 *
 * `metrics` are em-relative values measured from the font file:
 * - `ascent` / `descent`: the hhea ascender / descender, which Android and iOS use for line layout
 *   (the method behind apps/mobile/src/theme/font-metrics.ts).
 * - `inkTop` / `inkBottom`: the highest / deepest ink of the text the app actually shows, measured
 *   by shaping (HarfBuzz, marks positioned and stacked) every distinct word of the role's text in
 *   the bundled study database: Quranic words and segments plus the "۝ + Urdu digits" ayah-end
 *   marker for `quran`; every Urdu learning field (meanings, explanations, topics, practice) for
 *   `urdu`, including the Quranic words quoted inside it. Re-measure when new Surahs add text.
 * - `inkPeak`: the ink of the few words that reach higher than `inkTop`. Line heights leave them out.
 * - `inkSide`: how far ink reaches past either side of a line, over every word of the role's text
 *   (a pause sign after a word, the top stroke of ک in Nastaliq before one); rounded up. A phone
 *   draws a text only inside its own box (see apps/mobile/src/components/text.tsx).
 * - `space`: the width of a space.
 * Line heights derived from them keep marks from clipping (see apps/mobile/src/theme/font-metrics.ts).
 *
 * `scale` matches each font's visual letter size (alef and letter-body height) to the role
 * default, so switching fonts keeps text sizes balanced.
 */
export type FontRole = 'quran' | 'urdu';
export type FontStyleKind = 'uthmani' | 'indopak' | 'naskh' | 'nastaliq';
/**
 * Quranic orthography (the text, not only the letterforms): 'uthmani' is the Madani text the
 * lessons store in `Word.arabic` (Quran.com text_uthmani: alif wasla U+0671, sukun U+0652, U+06DF
 * …); 'indopak' is the South Asian text in `Word.arabicIndoPak` (Quran.com text_indopak: plain alif
 * with fatha, attached waqf signs …; every jazm written U+0652, see content-pipeline/full-quran).
 */
export type QuranScript = 'uthmani' | 'indopak';

export interface FontMetrics {
  /** Typographic ascent / descent (positive) in em, as used by the platform for line layout. */
  readonly ascent: number;
  readonly descent: number;
  /** Highest / deepest glyph ink (all marks) above / below the baseline in em. */
  readonly inkTop: number;
  readonly inkBottom: number;
  /** Ink of a few words above `inkTop`, for which the lines are not set further apart. */
  readonly inkPeak?: number;
  /** The farthest glyph ink past the left or right end of a line, and the width of a space, in em. */
  readonly inkSide: number;
  readonly space: number;
  /** Quran fonts only: the widest word of the Quran in em, so that a size can be chosen to fit it. */
  readonly widestWord?: number;
}

export interface ReadingFont {
  readonly id: string;
  readonly role: FontRole;
  readonly family: string;
  /** File name in the fonts folders. */
  readonly file: string;
  /** Large fonts only: the WOFF2 packaging of the same font that the web serves instead of `file`. */
  readonly webFile?: string;
  /**
   * Download size of `webFile` in MB. The web then loads the font only once it is chosen: its
   * Settings option shows this size instead of a preview until then.
   */
  readonly webDownloadMB?: number;
  readonly label: string;
  readonly labelUrdu: string;
  readonly kind: FontStyleKind;
  /**
   * Quran fonts only: the orthography the font is designed for. An 'indopak' font draws Uthmani
   * marks in its own (Madani) way, e.g. a mark over every alif wasla, so it is given the IndoPak
   * text when the data has it (see `quranText`).
   */
  readonly script?: QuranScript;
  /** Visual size relative to the default font of its role (1 = same); keeps text sizes balanced. */
  readonly scale: number;
  readonly metrics: FontMetrics;
  /**
   * The font pulls the letters on both sides of a space together, so its words nearly touch. Its
   * spaces come from another font: web fonts.css, mobile components/text.tsx.
   */
  readonly tightSpaces?: true;
  /** Apple's text engine leaves this font's ready-made «کیا» blank: see `spellKia`. */
  readonly appleSkipsKia?: true;
  /** Letters and signs of quoted Quranic words that the font cannot draw: see `avoidMissing`. */
  readonly missing?: string;
  /** Signs that the font prints over each other, and how it draws the same signs: see `drawnSigns`. */
  readonly signs?: { readonly find: RegExp; readonly draw: string };
  /**
   * 'OFL-1.1', or 'permission' for a font bundled under the rights holder's written permission
   * (recorded in the license file next to it; see THIRD_PARTY_NOTICES.md).
   */
  readonly license: 'OFL-1.1' | 'permission';
  /**
   * Set when the font lacks characters used in the role's text: those characters are drawn by a
   * fallback font. Short and user-facing (English / Urdu); the exact code points are in comments.
   */
  readonly coverageNote?: string;
  readonly coverageNoteUrdu?: string;
}

const kia = /((?:^|[^\p{L}\p{M}]|[ءآأؤإاٱدڈذرڑزژوۓے])\p{M}*[کك][یي])(?=ا)/gu;

/**
 * Jameel Noori Nastaleeq has one ready-made shape for «کیا», which Apple's text engine cannot draw:
 * iPhones, iPads and Macs show a gap for it, also inside «لڑکیاں». An invisible joiner after the «ی»,
 * added only to the text being drawn, makes the font use its separate letters, which look the same.
 */
export const spellKia = (text: string) => text.replace(kia, '$1\u200D');

const hamzaPair = /[اوہي]\u0654/g;

/**
 * The text as a font that cannot draw some of its characters (`ReadingFont.missing`) shows it best:
 * «ؤ» as one letter instead of «و» and a hamza, and no stretch under a small alif, «هٰذَا» for «هَـٰذَا»,
 * which would leave a Nastaliq word in pieces. Only for the text being drawn.
 */
export function avoidMissing(text: string, missing: string): string {
  const composed = missing.includes('\u0654')
    ? text.replace(hamzaPair, (pair) => pair.normalize('NFC'))
    : text;
  return missing.includes('\u0640') ? composed.replaceAll('\u0640\u0670', '\u0670') : composed;
}

/**
 * Al Qalam has one shape for each group of pause signs with the three dots, in which the dots stand
 * above the others. It takes the dots last; first, as Quran.com sends them («رَيْبَۛۚۖ», 2:2), they are
 * printed over the others. Six words with a group that the font lacks stay as they are.
 */
const threeDotsLast = { find: /\u06DB([\u0615\u06D6-\u06DA]+)/g, draw: '$1\u06DB' };
/**
 * Noto Naskh draws the madd over a small alif only as U+06E4; U+0653, which looks the same, runs
 * through the alif («يَـٰٓأَيُّهَا», 1,022 words, and as many quoted in the Urdu explanations).
 */
const maddOverSmallAlif = { find: /\u0670\u0653/g, draw: '\u0670\u06E4' };

/**
 * The text with its signs in the order or code in which this font keeps them apart. The reader sees
 * the same signs. Only for the text being drawn.
 */
export const drawnSigns = (text: string, font: Pick<ReadingFont, 'signs'>): string =>
  font.signs ? text.replace(font.signs.find, font.signs.draw) : text;

const letter = '[\\u0620-\\u064A\\u0671-\\u06D3\\u06D5\\u06E5\\u06E6\\u06EE\\u06EF\\u06FA-\\u06FF]';
const joinsNoLetterAfter = 'آأؤإاٱةدڈذرڑزژوۀۃےۓءٴۥۦ';
const joinsNoLetterBefore = 'ءٴۥۦ';
const letterBefore = new RegExp(`(${letter})\\p{M}*$`, 'u');
const letterAfter = new RegExp(`^\\p{M}*(${letter})`, 'u');
const splitters = new Map<string, RegExp>();

/** Finds the letters of `missing`, each with the signs on it, and the signs of `missing`. */
function missingPieces(missing: string): RegExp {
  let splitter = splitters.get(missing);
  if (!splitter) {
    const signs = missing.replace(/\P{M}/gu, '');
    const letters = missing.replace(/\p{M}/gu, '');
    splitter = new RegExp(`(${letters ? `[${letters}]\\p{M}*|` : ''}[${signs}]+)`, 'u');
    splitters.set(missing, splitter);
  }
  return splitter;
}

/**
 * Splits a text at the letters and signs its font cannot draw (`ReadingFont.missing`): every second
 * piece is to be drawn in another font. Left to itself, iOS takes the letter under a missing sign
 * from another font as well, and the word came apart there: the «م» of «قَوْمًۭا». Invisible joiners
 * keep the letters on both sides joined.
 */
export function splitAtMissing(text: string, missing: string): string[] {
  const pieces = text.split(missingPieces(missing));
  let end = 0;
  const joined = pieces.slice(1).map((_, index) => {
    end += pieces[index]!.length;
    // A letter carries far fewer signs than this.
    const before = letterBefore.exec(text.slice(Math.max(0, end - 9), end))?.[1];
    const after = letterAfter.exec(text.slice(end, end + 9))?.[1];
    return (
      !!before &&
      !!after &&
      !joinsNoLetterAfter.includes(before) &&
      !joinsNoLetterBefore.includes(after)
    );
  });
  return pieces.map((piece, index) =>
    /\P{M}/u.test(piece)
      ? `${joined[index - 1] ? '\u200D' : ''}${piece}${joined[index] ? '\u200D' : ''}`
      : piece,
  );
}

export const readingFonts: readonly ReadingFont[] = [
  {
    id: 'amiri-quran',
    role: 'quran',
    family: 'AmiriQuran',
    file: 'amiri-quran.ttf',
    label: 'Amiri Quran',
    labelUrdu: 'امیری قرآن',
    kind: 'uthmani',
    script: 'uthmani',
    scale: 1,
    // Shaped ink: «ذَّٰ» reaches 1.42em; «أَلِيمٌۭ» (small low meem under a final meem) 0.95em, deeper
    // than the head bounding box (0.835em) that the old tokens.ts fontMetrics used. Quran.com's
    // pause signs after a space («رَيْبَ ۛ», 4,576 words) are drawn on the space up to 1.815em,
    // exactly the ascent, so native line boxes already hold them; they are left out of inkTop
    // because the web scales other fonts' line heights relative to this one.
    metrics: {
      ascent: 1.815,
      descent: 0.634,
      inkTop: 1.42,
      inkBottom: 0.95,
      inkSide: 0.25,
      space: 0.292,
      widestWord: 4.3,
    },
    license: 'OFL-1.1',
  },
  {
    // The id predates the switch from the standard to the Web version, so saved choices still apply.
    id: 'al-qalam-quran-majeed',
    role: 'quran',
    family: 'AlQalamQuranMajeedWeb',
    file: 'al-qalam-quran-majeed-web.ttf',
    label: 'Al Qalam Quran Majeed Web',
    labelUrdu: 'القلم قرآن مجید ویب',
    kind: 'indopak',
    // An IndoPak Quran face. It draws Uthmani text as given, so alif wasla (U+0671) keeps its
    // wasla mark (unwritten in IndoPak); Quran.com's IndoPak text (alif U+0627 + fatha …) reads as
    // an IndoPak mushaf. It draws U+0652 as the half-circle jazm and U+06E1 as a small circle; the
    // IndoPak text uses U+0652 only.
    script: 'indopak',
    // Alef 0.656em vs Amiri Quran 0.696em, letter bodies slightly taller: same visual size.
    scale: 1,
    // hhea line gap is 0. Ink of the Uthmani study text: «فَأُو۟لَـٰٓئِكَ» reaches 1.337em, «وَبِيَعٌۭ»
    // 0.653em below. The IndoPak text it shows instead (Quran.com text_indopak of the same ayahs,
    // 7295 distinct words) stacks higher: «تَمَنّٰٓى» 1.503em, «حَتّٰٓى» 1.493em (99.9% within
    // 1.382em), and seven words with a madd over a shadda and a small alif («فَتَلَقّٰٓى») 1.621em;
    // 0.62em below. Every word and the "۝ + Urdu digits" ayah-end marker shape without
    // .notdef (the marker's digits are placed inside the circle by the font).
    // The Web version matches the standard one it replaced: same line metrics, space and tallest
    // and deepest ink. It lacks only U+06E5, which the IndoPak text never uses.
    // Pause signs reach 0.59em past the end of a word; a few signs before a word 0.41em.
    metrics: {
      ascent: 1.238,
      descent: 0.5,
      inkTop: 1.51,
      inkBottom: 0.66,
      inkPeak: 1.63,
      inkSide: 0.6,
      space: 0.099,
      widestWord: 4.45,
    },
    signs: threeDotsLast,
    license: 'permission',
  },
  {
    id: 'scheherazade-new',
    role: 'quran',
    family: 'ScheherazadeNew',
    file: 'scheherazade-new.ttf',
    label: 'Scheherazade New',
    labelUrdu: 'شہرزاد نیو',
    kind: 'naskh',
    // General Naskh faces (no IndoPak orthography design): they keep the stored Uthmani text.
    script: 'uthmani',
    scale: 1,
    metrics: {
      ascent: 1.343,
      descent: 0.697,
      inkTop: 1.588,
      inkBottom: 1.22,
      inkSide: 0.3,
      space: 0.269,
      widestWord: 5.1,
    },
    license: 'OFL-1.1',
  },
  {
    id: 'noto-naskh-quran',
    role: 'quran',
    family: 'Naskh',
    file: 'naskh.ttf',
    label: 'Noto Naskh Arabic',
    labelUrdu: 'نوٹو نسخ',
    kind: 'naskh',
    script: 'uthmani',
    scale: 1,
    metrics: {
      ascent: 1.069,
      descent: 0.634,
      inkTop: 1.277,
      inkBottom: 0.6,
      inkPeak: 1.3,
      inkSide: 0.1,
      space: 0.221,
      widestWord: 4.9,
    },
    signs: maddOverSmallAlif,
    license: 'OFL-1.1',
  },
  {
    id: 'noto-naskh',
    role: 'urdu',
    family: 'Naskh',
    file: 'naskh.ttf',
    label: 'Noto Naskh Arabic',
    labelUrdu: 'نوٹو نسخ',
    kind: 'naskh',
    scale: 1,
    metrics: {
      ascent: 1.069,
      descent: 0.634,
      inkTop: 1.277,
      inkBottom: 0.6,
      inkPeak: 1.3,
      inkSide: 0.1,
      space: 0.221,
      widestWord: 4.9,
    },
    signs: maddOverSmallAlif,
    license: 'OFL-1.1',
  },
  {
    id: 'noto-nastaliq',
    role: 'urdu',
    family: 'Nastaliq',
    file: 'nastaliq.ttf',
    label: 'Noto Nastaliq Urdu',
    labelUrdu: 'نوٹو نستعلیق',
    kind: 'nastaliq',
    // Alef and letter bodies are ~1.3x Naskh's at the same size; 0.85 keeps Nastaliq legible.
    scale: 0.85,
    // Ink: the Nastaliq cascade of «لَيَجْمَعَنَّكُمْ» reaches 2.72em; ﷺ reaches 1.382em below.
    // 99.9% of words stay within 2.35em / 0.78em.
    // To the side: the stroke of کی reaches 0.38em before the word.
    metrics: {
      ascent: 1.904,
      descent: 0.596,
      inkTop: 2.72,
      inkBottom: 1.382,
      inkSide: 0.4,
      space: 0.132,
    },
    license: 'OFL-1.1',
    // Missing the Quranic marks quoted inside Urdu explanations, chiefly U+06DF, U+06ED and U+06E2;
    // the small letters U+06E5 and U+06E6 stand by themselves, so any font may draw them.
    missing: '\u06D7\u06DA\u06DC\u06DF\u06E2\u06E3\u06E7\u06E8\u06EA\u06EB\u06EC\u06ED',
    coverageNote: 'Some Quranic marks in quoted Arabic words use a fallback font.',
    coverageNoteUrdu:
      'وضاحتوں میں منقول قرآنی الفاظ کی بعض علامتیں متبادل فونٹ میں دکھائی دیتی ہیں۔',
  },
  {
    id: 'jameel-noori-nastaleeq',
    role: 'urdu',
    family: 'JameelNooriNastaleeq',
    file: 'jameel-noori-nastaleeq.ttf',
    webFile: 'jameel-noori-nastaleeq.woff2',
    webDownloadMB: 10,
    label: 'Jameel Noori Nastaleeq',
    labelUrdu: 'جمیل نوری نستعلیق',
    kind: 'nastaliq',
    // Drawn small and narrow (alef 0.543em vs Naskh 0.671em); 1.3 matches Noto Nastaliq's look.
    scale: 1.3,
    // Ink: «لِّلْمُحْسِنِينَ» reaches 2.035em, «إِبْرَٰهِـۧمَ» 0.503em below; 99.9% of words stay
    // within 1.692em / 0.459em.
    metrics: {
      ascent: 1.255,
      descent: 0.439,
      inkTop: 2.035,
      inkBottom: 0.503,
      inkSide: 0.3,
      space: 0.195,
    },
    tightSpaces: true,
    appleSkipsKia: true,
    license: 'permission',
    // Missing characters of the Quranic words quoted in Urdu explanations, chiefly alif wasla
    // U+0671, tatweel U+0640, U+06DF, U+06ED, U+06E2 and U+0654; U+06E5 and U+06E6 as above.
    missing:
      '\u0671\u0640\u0654\u06D7\u06DA\u06DC\u06DF\u06E0\u06E2\u06E3\u06E7\u06E8\u06EA\u06EB\u06EC\u06ED',
    coverageNote: 'Some letters and marks in quoted Arabic words use a fallback font.',
    coverageNoteUrdu:
      'وضاحتوں میں منقول قرآنی الفاظ کے بعض حروف اور علامتیں متبادل فونٹ میں دکھائی دیتی ہیں۔',
  },
  {
    id: 'lateef',
    role: 'urdu',
    family: 'Lateef',
    file: 'lateef.ttf',
    label: 'Lateef',
    labelUrdu: 'لطیف',
    kind: 'naskh',
    // Lateef is drawn small (alef 0.53em vs Naskh 0.67em; letter bodies about two thirds).
    scale: 1.35,
    metrics: {
      ascent: 0.946,
      descent: 0.5,
      inkTop: 1.154,
      inkBottom: 0.848,
      inkSide: 0.2,
      space: 0.151,
    },
    license: 'OFL-1.1',
  },
  {
    id: 'scheherazade-new-urdu',
    role: 'urdu',
    family: 'ScheherazadeNew',
    file: 'scheherazade-new.ttf',
    label: 'Scheherazade New',
    labelUrdu: 'شہرزاد نیو',
    kind: 'naskh',
    scale: 1,
    metrics: {
      ascent: 1.343,
      descent: 0.697,
      inkTop: 1.588,
      inkBottom: 1.22,
      inkSide: 0.3,
      space: 0.269,
      widestWord: 5.1,
    },
    license: 'OFL-1.1',
  },
];

export const defaultFontIds: Readonly<Record<FontRole, string>> = {
  quran: 'amiri-quran',
  urdu: 'noto-naskh',
};

export function fontsForRole(role: FontRole): readonly ReadingFont[] {
  return readingFonts.filter((font) => font.role === role);
}

/**
 * The Quranic text to display for a word in a font: the IndoPak text for an IndoPak font when the
 * word has one, otherwise the stored Uthmani `arabic`. Display only: search, ids, grammar data and
 * Corpus segments stay on `arabic`.
 */
export function quranText(
  word: { readonly arabic: string; readonly arabicIndoPak?: string },
  font: Pick<ReadingFont, 'script' | 'signs'>,
): string {
  return drawnSigns((font.script === 'indopak' && word.arabicIndoPak) || word.arabic, font);
}

/** The Corpus's headword without the number by which it tells words of the same spelling apart. */
export const headword = (lemma: string): string => lemma.replace(/\d+$/, '');

/**
 * Whether a verb form is an Urdu remark, «مضارع مستعمل نہیں (فعلِ جامد)». It has letters that Arabic
 * does not use, and belongs in the Urdu font.
 */
export const isUrduRemark = (form: string): boolean => /[ٹپچڈڑژکگںہھیے]/.test(form);

/**
 * Pause (waqf) marks that IndoPak fonts draw past the end of their word: they have no advance
 * width, and in Al Qalam Quran Majeed their ink reaches 0.3-0.5em beyond the word (U+0615,
 * U+06D6-U+06DB, U+06E9, U+06EB and the font's private-use waqf glyphs; measured from the font
 * file). In some words the last vowel sign comes after the mark.
 */
const overhangingPauseMark =
  /[\u0615\u06D6-\u06DB\u06E9\u06EB\uE000-\uF8FF](?: \u2060?)?[\u0614\u064B-\u0652]?$/;

/**
 * A word's text kept together: some IndoPak words contain a space («ذٰ لِكَ», «وَ يُقِيۡمُوۡنَ»). The word
 * joiner after it forbids a line break there, and tells it from the wider space between two words
 * (spaceQuranText).
 */
export const unbrokenWord = (text: string): string => text.replace(/ (?!\u2060)/g, ' \u2060');

/** Al Qalam Quran Majeed's space advance (em); its gaps are counted in these spaces. */
const indoPakSpace = 0.1;

/**
 * The separator between two Quranic words in running text (display only), after the word
 * `previous` as shown. Uthmani fonts use a plain space. IndoPak fonts get a wider gap: Al Qalam's
 * space is only 0.1em (words nearly touched) and a pause mark ending the previous word overprinted
 * the next one (3:2 «هُوَۙ الۡحَىُّ»). The gap is made of ordinary spaces only: Al Qalam has no
 * thin, en or figure space, and the fallback glyphs threw Android's justified line widths off. A
 * line breaks only after the last space. The wide gap after a pause mark keeps its spaces before a
 * word joiner (U+2060), so only its last space hangs at a line end: a long run of hanging spaces
 * pushed the start of that line past the edge on Android (2:2 ending with «فِيۡهِۛۚ»).
 */
export function quranWordGap(previous: string, font: Pick<ReadingFont, 'script'>): string {
  const extra = quranWordGapExtra(previous, font);
  const spaces = ' '.repeat(Math.round(extra / indoPakSpace));
  return extra < 0.5 ? `${spaces} ` : `${spaces}\u2060 `;
}

/**
 * The width (em) that `quranWordGap` adds to one ordinary space: 0 (Uthmani), 0.2 (IndoPak) or
 * 0.7 (IndoPak, after an overhanging pause mark). On the web, where repeated spaces collapse, one
 * space has this `word-spacing` instead, and the room for the mark belongs to the word before it
 * (quranWordEndRoom): the mark then stays in the column at the end of a line.
 */
export function quranWordGapExtra(previous: string, font: Pick<ReadingFont, 'script'>): number {
  if (font.script !== 'indopak') return 0;
  return overhangingPauseMark.test(previous) ? 0.7 : 0.2;
}

/**
 * The room (em) to leave after a word in a box of its own (a word block, a chip, every word on the
 * web), so that an overhanging pause mark stays inside the box.
 */
export function quranWordEndRoom(word: string, font: Pick<ReadingFont, 'script'>): number {
  return font.script === 'indopak' && overhangingPauseMark.test(word) ? 0.5 : 0;
}

/**
 * The non-breaking gap between an ayah's last word (as shown) and its ayah-end marker, so the
 * marker never starts a line alone. Uthmani fonts use a no-break space. Al Qalam's no-break space
 * has no width, so IndoPak fonts use ordinary spaces (see quranWordGap) closed by a word joiner
 * (U+2060): no line break is allowed before a word joiner, so none falls inside the gap.
 */
export function quranAyahEndGap(lastWord: string, font: Pick<ReadingFont, 'script'>): string {
  if (font.script !== 'indopak') return '\u00A0';
  return ' '.repeat(Math.round(quranAyahEndGapExtra(lastWord, font) / indoPakSpace)) + '\u2060';
}

/** The width (em) of `quranAyahEndGap` for IndoPak fonts (0 for Uthmani fonts' no-break space). */
export function quranAyahEndGapExtra(lastWord: string, font: Pick<ReadingFont, 'script'>): number {
  if (font.script !== 'indopak') return 0;
  return overhangingPauseMark.test(lastWord) ? 0.8 : 0.3;
}

/**
 * Running Quranic text joined by single spaces (an ayah, or part of one) with each space between
 * two words replaced by `quranWordGap`; those inside a word (unbrokenWord) stay. `before` is the
 * text shown just before `text` (for a part of an ayah).
 */
export function spaceQuranText(
  text: string,
  font: Pick<ReadingFont, 'script'>,
  before = '',
): string {
  if (font.script !== 'indopak') return text;
  // Four characters are enough to know a pause mark, also with a vowel sign after it.
  return text.replace(/ (?!\u2060)/g, (_, offset: number) =>
    quranWordGap(offset > 0 ? text.slice(Math.max(0, offset - 4), offset) : before, font),
  );
}

/** A root, a headword or a verb form in a font. They are Uthmani in every font. */
export const quranForm = (text: string, font: Pick<ReadingFont, 'script' | 'signs'>): string =>
  spaceQuranText(drawnSigns(text, font), font);

/** A practice option's text in a font: the IndoPak text of a Quranic word option for an IndoPak font. */
export function practiceOptionText(
  option: { readonly text: string; readonly textIndoPak?: string },
  font: Pick<ReadingFont, 'script' | 'signs'>,
): string {
  return drawnSigns((font.script === 'indopak' && option.textIndoPak) || option.text, font);
}

/** The space before a pause sign of the Uthmani text («رَيْبَ ۛ»): the sign must not begin a line. */
const spaceBeforeSign = / +(?=[\u06D6-\u06DC\u06E9])/g;

/** A word, or an ayah of `joinIndoPak`, as running text draws it: no line break inside a word. */
export function runningText(text: string, font: Pick<ReadingFont, 'script' | 'signs'>): string {
  const signs = drawnSigns(text, font);
  // Al Qalam's no-break space has no width.
  if (font.script === 'indopak') return signs;
  return signs.replace(spaceBeforeSign, (spaces) => '\u00A0'.repeat(spaces.length));
}

/**
 * A grammar-topic example's word and ayah in one orthography for a font (see `quranText`): the
 * IndoPak pair when the font is IndoPak and both texts exist, otherwise the Uthmani pair, so the
 * word can always be located in the ayah.
 */
export function exampleQuranText(
  example: {
    readonly wordArabic: string;
    readonly wordArabicIndoPak: string;
    readonly ayahArabic: string;
    readonly ayahArabicIndoPak: string;
  },
  font: Pick<ReadingFont, 'script' | 'signs'>,
): { readonly word: string; readonly ayah: string } {
  const [word, ayah] =
    font.script === 'indopak' && example.wordArabicIndoPak && example.ayahArabicIndoPak
      ? [unbrokenWord(example.wordArabicIndoPak), example.ayahArabicIndoPak]
      : [example.wordArabic, example.ayahArabic];
  return { word: runningText(word, font), ayah: runningText(ayah, font) };
}

/** A space-led pause/sajdah sign token of Quran.com's Uthmani text (« ۛ», «  ۖ», « ۩‏»). */
const pauseToken = / *[\u06d6-\u06dc\u06e9\u200e\u200f\u061c]+(?: |$)/y;

/**
 * Whether the character at `index` is a space between two words: not the space inside an IndoPak
 * word (unbrokenWord), before a pause sign («رَيْبَ ۛ») or after a leading rub el hizb
 * («۞ هَيْهَاتَ», 23:36:1).
 */
function separatesWords(text: string, index: number): boolean {
  if (text[index] !== ' ' || text[index + 1] === '\u2060') return false;
  if (index === 1 && text[0] === '\u06de') return false;
  pauseToken.lastIndex = index + 1;
  return !pauseToken.test(text);
}

/**
 * Split an ayah (its words joined by single spaces) around the word at `position` (1-based), for
 * highlighting it in place; null when the word text is not in the ayah. Words may themselves
 * contain spaces, so the ayah is not split on spaces: the word is the first match between two of
 * them with at least `position - 1` spaces between words before it.
 */
export function splitAyahAtWord(
  ayah: string,
  word: string,
  position: number,
): { readonly before: string; readonly word: string; readonly after: string } | null {
  if (!word) return null;
  let found = -1;
  let spaces = 0;
  let counted = 0;
  for (let index = ayah.indexOf(word); index >= 0; index = ayah.indexOf(word, index + 1)) {
    const end = index + word.length;
    if ((index > 0 && ayah[index - 1] !== ' ') || (end < ayah.length && ayah[end] !== ' ')) continue;
    for (; counted < index; counted += 1) if (separatesWords(ayah, counted)) spaces += 1;
    if (found < 0) found = index;
    if (spaces >= position - 1) {
      found = index;
      break;
    }
  }
  if (found < 0) return null;
  return {
    before: ayah.slice(0, Math.max(found - 1, 0)),
    word,
    after: ayah.slice(found + word.length + 1),
  };
}

/** The font for a stored id, falling back to the role default for unknown/stale ids. */
export function resolveFont(role: FontRole, id: string | null | undefined): ReadingFont {
  return (
    readingFonts.find((font) => font.role === role && font.id === id) ??
    readingFonts.find((font) => font.id === defaultFontIds[role])!
  );
}
