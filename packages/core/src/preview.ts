import { quranText, runningText, spaceQuranText, type ReadingFont } from './fonts';
import { joinIndoPak } from './grammar/resolve';
import type { Ayah, StudyData, Word } from './types';

const enoughWords = 4;

/**
 * The ayah in which Settings shows the fonts, text sizes and translations: the chapter's first one
 * with a few words, because «الٓمٓ» alone shows little of a font. Without one, the longest.
 */
export function previewAyah(
  study: StudyData | null | undefined,
): { ayah: Ayah; words: Word[] } | null {
  const lengths = new Map<number, number>();
  for (const word of study?.words ?? []) lengths.set(word.ayah, (lengths.get(word.ayah) ?? 0) + 1);
  const length = (ayah: Ayah) => lengths.get(ayah.number) ?? 0;
  const ayah =
    study?.ayahs.find((entry) => length(entry) >= enoughWords) ??
    [...(study?.ayahs ?? [])].sort((a, b) => length(b) - length(a))[0];
  if (!study || !ayah) return null;
  return { ayah, words: study.words.filter((word) => word.ayah === ayah.number) };
}

// Samples of the texts in Settings are whole words, with «…» where the text goes on: cut off at the
// end of a line, a word lost some of its letters, and iPhones leave out the sign. The space before
// it does not break, so the sign never stands alone on a line.
const goesOn = '\u00A0…';

/** The start of an ayah in a Quran font. */
export function quranSample(words: readonly Word[], font: ReadingFont, limit = 6): string {
  const start = words.slice(0, limit).map((word) => quranText(word, font));
  const joined = font.script === 'indopak' ? joinIndoPak(start) : start.join(' ');
  const text = spaceQuranText(runningText(joined, font), font);
  return words.length > limit ? text + goesOn : text;
}

/** The start of a translation. */
export function textSample(text: string, limit = 12): string {
  const words = text.split(' ');
  return words.length > limit ? words.slice(0, limit).join(' ') + goesOn : text;
}
