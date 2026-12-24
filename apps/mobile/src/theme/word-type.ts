import type { Word } from '@quran-grammar/core';
import type { Palette } from './palettes';

/** The colours of a word type's label: verbs blue, particles amber, nouns and pronouns green. */
export function wordTypeColors(colors: Palette, pos: Word['pos']) {
  if (pos === 'verb') return { backgroundColor: colors.blueWash, color: colors.blue };
  if (pos === 'particle') return { backgroundColor: colors.amberWash, color: colors.amber };
  return { backgroundColor: colors.wash, color: colors.primary };
}
