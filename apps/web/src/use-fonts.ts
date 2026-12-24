import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { resolveFont, type FontRole, type ReadingFont } from '@quran-grammar/core';
import { reportError } from './error-reports';
import { useSetting } from './use-setting';

/**
 * What follows the chosen family in every font stack: the role's default font, in case the chosen
 * one fails to load, and for Urdu the interface font, which draws Latin letters (see fonts.css).
 */
const fallbacks: Readonly<Record<FontRole, string>> = {
  quran: 'AmiriQuran, serif',
  urdu: 'Naskh, var(--font-ui)',
};

const round = (value: number) => String(Math.round(value * 1000) / 1000);

/**
 * The line of a Quran font: the height at which no sign of one line touches the next, and how far
 * the text moves down (in em) to stand in the middle of it. Browsers centre a line on the font's
 * ascent and descent, which do not tell where its highest and deepest signs are.
 * The pause signs after a word stand above the other signs, but within the ascent (see the metrics
 * in core fonts.ts); roots, headwords and verb forms have none.
 */
export function quranLine({ metrics }: ReadingFont, pauseSigns = true) {
  const { ascent, descent, inkTop, inkBottom } = metrics;
  const top = pauseSigns ? Math.max(inkTop, ascent) : inkTop;
  return {
    height: pauseSigns ? Math.max(2.35, top + inkBottom) : top + inkBottom,
    shift: (top - inkBottom - (ascent - descent)) / 2,
  };
}

/**
 * Line height of Urdu text, as on the phones: 28px for text of 16px, but at least the font's own
 * line, which is much taller for a Nastaliq.
 */
export const urduLine = (font: ReadingFont) =>
  Math.max(1.75 / font.scale, font.metrics.ascent + font.metrics.descent);

export const fontStack = (font: ReadingFont) => `'${font.family}', ${fallbacks[font.role]}`;

/**
 * Custom properties for the chosen fonts, applied on the document root and read by styles.css:
 * - `--font-quran` / `--font-urdu`: font stacks.
 * - `--quran-scale` / `--urdu-scale`: font-size multipliers from the registry `scale`.
 * - `--quran-line` / `--quran-shift`: line height and shift of Quranic text, and the same for words
 *   without pause signs, `--quran-word-line` / `--quran-word-shift` (see quranLine).
 * - `--urdu-line`: line height of Urdu text.
 */
function fontVariables(quran: ReadingFont, urdu: ReadingFont): Record<string, string> {
  const line = quranLine(quran);
  const wordLine = quranLine(quran, false);
  return {
    '--font-quran': fontStack(quran),
    '--font-urdu': fontStack(urdu),
    '--quran-scale': round(quran.scale),
    '--urdu-scale': round(urdu.scale),
    '--quran-line': round(line.height),
    '--quran-shift': round(line.shift),
    '--quran-word-line': round(wordLine.height),
    '--quran-word-shift': round(wordLine.shift),
    '--urdu-line': round(urduLine(urdu)),
  };
}

const facesOf = (family: string) =>
  [...document.fonts].filter((face) => face.family.replace(/["']/g, '') === family);

/** A face that has failed is not asked for again. With its rule set anew there is a new face. */
function renewFaces(family: string) {
  for (const sheet of document.styleSheets) {
    // The sheet of a browser extension cannot be read.
    if (sheet.href && !sheet.href.startsWith(location.origin)) continue;
    [...sheet.cssRules].forEach((rule, index) => {
      if (!(rule instanceof CSSFontFaceRule)) return;
      if (rule.style.getPropertyValue('font-family').replace(/["']/g, '') !== family) return;
      sheet.deleteRule(index);
      sheet.insertRule(rule.cssText, index);
    });
  }
}

/**
 * Loads all files of a font: letters and the space can come from two of them (see fonts.css). It may
 * have failed before, in a preview in Settings, so a failure counts only the second time.
 * The faces are asked themselves. In Safari the promise of `document.fonts.load` stays open when a
 * rule is set anew meanwhile, and the `status` of a face that is still loading is "error".
 */
async function loadFont({ family }: ReadingFont) {
  const load = () => Promise.all(facesOf(family).map((face) => face.load()));
  try {
    await load();
  } catch {
    renewFaces(family);
    await load();
  }
}

/** A font that has not arrived: the text is in the default font of its role meanwhile. */
export type FontProblem = 'loading' | 'failed';

const parseQuranFont = (stored: string | null) => resolveFont('quran', stored);
const parseUrduFont = (stored: string | null) => resolveFont('urdu', stored);
const fontId = (font: ReadingFont) => font.id;

/** The Quran font and the Urdu font (Settings → Fonts). */
export function useFonts() {
  const quran = useSetting('quran-grammar.quran-font', parseQuranFont, fontId);
  const urdu = useSetting('quran-grammar.urdu-font', parseUrduFont, fontId);
  const [problems, setProblems] = useState<Readonly<Record<string, FontProblem | null>>>({});
  const shown = (font: ReadingFont) => (problems[font.id] ? resolveFont(font.role, null) : font);
  const quranFont = shown(quran.value);
  const urduFont = shown(urdu.value);

  // Layout effect: the variables are in place before the first paint (no flash of another font).
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    for (const [name, value] of Object.entries(fontVariables(quranFont, urduFont)))
      style.setProperty(name, value);
  }, [quranFont, urduFont]);

  const load = useCallback((font: ReadingFont) => {
    const note = (problem: FontProblem | null) =>
      setProblems((current) =>
        (current[font.id] ?? null) === problem ? current : { ...current, [font.id]: problem },
      );
    // Nearly always the font is there before anyone could read a message.
    const slow = setTimeout(() => note('loading'), 500);
    loadFont(font)
      .then(
        () => note(null),
        (error: unknown) => {
          note('failed');
          if (navigator.onLine) reportError(error, 'handled', `font ${font.id}`);
        },
      )
      .finally(() => clearTimeout(slow));
  }, []);
  useEffect(() => load(quran.value), [quran.value, load]);
  useEffect(() => load(urdu.value), [urdu.value, load]);
  useEffect(() => {
    const again = () => {
      for (const font of [quran.value, urdu.value]) if (problems[font.id] === 'failed') load(font);
    };
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [quran.value, urdu.value, problems, load]);

  const changeFont = (role: FontRole, id: string) => {
    const font = resolveFont(role, id);
    const setting = role === 'quran' ? quran : urdu;
    // Chosen once more, a font that has failed gets another try.
    if (font === setting.value) load(font);
    setting.change(font);
  };

  return {
    chosen: { quran: quran.value, urdu: urdu.value },
    problems,
    quranFont,
    urduFont,
    changeFont,
    saveError: quran.saveError || urdu.saveError,
  };
}
