import { createContext, use, type ReactNode } from 'react';
import {
  avoidMissing,
  defaultFontIds,
  drawnSigns,
  resolveFont,
  spellKia,
  splitAtMissing,
  type ReadingFont,
} from '@quran-grammar/core';
import { isWebKit } from './browser';

/** Draws what other fonts lack: it has every letter and sign of the lessons. */
const completeFont = resolveFont('urdu', defaultFontIds.urdu);

/**
 * What the page shows for an Urdu text in this font: changes that only the font needs, never made to
 * the text itself (see `missing`, `signs` and `appleSkipsKia` in core fonts.ts). Where it lacks a sign
 * of a quoted Quranic word, browsers take the letter under it from another font as well. Safari
 * loses its joined form there («قَوْ م ا»), so it gets the sign alone, in an element of its own.
 */
export function drawnUrdu(text: string, font: ReadingFont): ReactNode {
  const avoided = drawnSigns(font.missing ? avoidMissing(text, font.missing) : text, font);
  const drawn = font.appleSkipsKia ? spellKia(avoided) : avoided;
  const pieces = isWebKit && font.missing ? splitAtMissing(drawn, font.missing) : [drawn];
  if (pieces.length === 1) return drawn;
  // The size in which the other font's letters are as large as this font's.
  const other = { fontFamily: completeFont.family, fontSize: `${1 / font.scale}em` };
  // Each piece in an element: a browser that translates the page replaces bare text, and React then
  // fails when it wants to take the text away.
  return pieces.map((piece, index) => (
    <span key={index} style={index % 2 === 1 ? other : undefined}>
      {piece}
    </span>
  ));
}

/** The Urdu font chosen in Settings. */
export const UrduFontContext = createContext(completeFont);

/** For every Urdu text of the lessons: `const urdu = useUrduText()`, then `{urdu(word.meaningUrdu)}`. */
export function useUrduText() {
  const font = use(UrduFontContext);
  return (text: string) => drawnUrdu(text, font);
}
