import { useLayoutEffect } from 'react';
import {
  parseTextSizes,
  resolveTextSize,
  serializeTextSizes,
  type TextSizeRole,
  type TextSizes,
} from '@quran-grammar/core';
import { useSetting } from './use-setting';

/**
 * Custom properties for the reader's text sizes (Settings → Text size), applied on the document
 * root and read by styles.css:
 * - `--quran-text-scale`: multiplies the font size of Quranic Arabic (word blocks, plain/mushaf
 *   text, the word panel heading, topic examples, Arabic practice options).
 * - `--translation-text-scale`: multiplies the font size of the ayah translations.
 * Line heights there are unitless multiples of the font size (with the font's ink extent from
 * use-fonts.ts), so they grow with the text and marks never clip.
 */
export function textSizeVariables(sizes: TextSizes): Record<string, string> {
  return {
    '--quran-text-scale': String(sizes.quran),
    '--translation-text-scale': String(sizes.translation),
  };
}

/** Quran and translation text sizes (Settings → Text size). */
export function useTextSize() {
  const {
    value: sizes,
    change,
    saveError,
  } = useSetting('quran-grammar.text-size', parseTextSizes, serializeTextSizes);

  // Layout effect: the sizes are in place before the first paint (no reflow after load).
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    for (const [name, value] of Object.entries(textSizeVariables(sizes))) {
      style.setProperty(name, value);
    }
  }, [sizes]);

  const changeTextSize = (next: Partial<Record<TextSizeRole, number>>) =>
    change({
      quran: resolveTextSize(next.quran ?? sizes.quran),
      translation: resolveTextSize(next.translation ?? sizes.translation),
    });

  return { textSizes: sizes, changeTextSize, saveError };
}
