import { Children, Fragment, createContext, use, type ReactNode, type Ref } from 'react';
import {
  PixelRatio,
  Platform,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';
import {
  avoidMissing,
  defaultFontIds,
  drawnSigns,
  fontsForRole,
  quranWordEndRoom,
  readingFonts,
  resolveFont,
  spellKia,
  splitAtMissing,
  type ReadingFont,
} from '@quran-grammar/core';
import { latinInUrdu, quranWordSlack } from '@/theme/tokens';

const isIOS = Platform.OS === 'ios';

/** How far the phone's own text size setting enlarges reading text, and the labels of controls. */
const maxTextScale = 2;
export const maxControlScale = 1.3;
/**
 * The room (dp) for a Quran word in a word block on a small phone, 360dp wide. No text is enlarged so
 * far that the widest word of its font would not fit in there.
 */
export const wordRoom = 268;
const widestWords = new Map(
  fontsForRole('quran').map((font) => [font.family, font.metrics.widestWord]),
);
export const largestWordSize = (family = '', room = wordRoom) =>
  room / (widestWords.get(family) ?? 4.3);

const FontScaleContext = createContext<number | null>(null);

/** The phone's own text size setting; 1 is the usual size. An error page may have no provider. */
export const useFontScale = () => use(FontScaleContext) ?? PixelRatio.getFontScale();

export function FontScaleProvider({ children }: { children: ReactNode }) {
  return <FontScaleContext value={useWindowDimensions().fontScale}>{children}</FontScaleContext>;
}

/** A piece of a Text, such as one word of an ayah; it grows with the Text around it. */
export const InlineText = NativeText;

/**
 * The style of a text and its sizes on the screen. They are worked out here and not by React Native,
 * which enlarges the letters and the line height separately: from Android 14 on the system enlarges
 * large sizes less than small ones, so the lines came too close together, and on any Android the
 * largest enlargement did not count for line heights.
 */
function useTextSize(style: StyleProp<TextStyle>, maxScale: number, room = wordRoom) {
  const flat = StyleSheet.flatten(style) ?? {};
  const { fontSize = 14, lineHeight } = flat;
  const limit = Math.max(1, Math.min(maxScale, largestWordSize(flat.fontFamily, room) / fontSize));
  const scale = Math.min(useFontScale(), limit);
  const size = fontSize * scale;
  return {
    flat,
    size,
    sizes: {
      fontSize: size,
      lineHeight: lineHeight === undefined ? undefined : lineHeight * scale,
    },
  };
}

/** The size on the screen of a text of `fontSize`, for a style that is not given to a Text. */
export const useScaledSize = (fontSize: number) =>
  fontSize * Math.min(useFontScale(), maxTextScale);

/** The sizes on the screen for the text of a native control, which has to be told not to scale it. */
export const useControlSizes = (style: StyleProp<TextStyle>) =>
  useTextSize(style, maxControlScale).sizes;

type Sizes = { readonly fontSize: number; readonly lineHeight: number | undefined };
const metrics = new Map(readingFonts.map((font) => [font.family, font.metrics]));

/**
 * A phone draws a text only inside its own box, which cut off the ink above and below it: a quoted
 * «لَيَجْمَعَنَّكُمْ» in the first line of a Nastaliq text lost its first letter. Padding belongs to the box;
 * the margins take its height back.
 */
function lineRoom(style: TextStyle, { fontSize, lineHeight }: Sizes): TextStyle | undefined {
  const font = metrics.get(style.fontFamily ?? '');
  if (!font || lineHeight === undefined) return undefined;
  const { ascent, descent, inkTop, inkBottom, inkPeak = inkTop } = font;
  // What a line is higher than the font's letters is shared out above and below them.
  const leading = (lineHeight - (ascent + descent) * fontSize) / 2;
  const top = Math.ceil(Math.max(0, (inkPeak - ascent) * fontSize - leading));
  const bottom = Math.ceil(Math.max(0, (inkBottom - descent) * fontSize - leading));
  return top + bottom > 0
    ? { paddingTop: top, marginTop: -top, paddingBottom: bottom, marginBottom: -bottom }
    : undefined;
}

/**
 * The same at the sides of a text: «کی» at the start of a Nastaliq line read as «لی». (Android draws
 * in this padding only with the style from plugins/with-text-room.js.)
 * `spaces` is the width of the spaces around a single word, `end` the room to keep after it.
 */
function sideRoom(style: TextStyle, size: number, spaces = 0, end = 0): TextStyle | undefined {
  const room = (metrics.get(style.fontFamily ?? '')?.inkSide ?? 0) * size;
  if (!room) return undefined;
  const wider = (width: TextStyle['width']) =>
    typeof width === 'number' ? width + 2 * room : width;
  return {
    paddingHorizontal: room,
    marginLeft: end - room - spaces,
    marginRight: -room - spaces,
    minWidth: wider(style.minWidth),
    maxWidth: wider(style.maxWidth),
  };
}

/**
 * Spaces of the system font, for a font whose own ones are too tight (`tightSpaces`). Both come to
 * 0.3 em: an en space on iOS, and a hair space added to the font's space on Android.
 */
const widerSpace = isIOS ? '\u2002' : '\u200A ';
const familyFonts = new Map(readingFonts.map((font) => [font.family, font]));
/** Draws what other fonts lack: it has every letter and sign of the lessons. */
const completeFont = resolveFont('urdu', defaultFontIds.urdu);

/**
 * What is drawn for a text in this font: changes that only the font needs, never made to the text
 * itself. Text does this for its own; native titles and hints have to ask for it.
 */
export function drawnText(text: string, family = ''): string {
  const font = familyFonts.get(family);
  if (!font) return text;
  let drawn = drawnSigns(font.missing ? avoidMissing(text, font.missing) : text, font);
  if (font.tightSpaces) drawn = drawn.replaceAll(' ', widerSpace);
  return isIOS && font.appleSkipsKia ? spellKia(drawn) : drawn;
}

const latinWords = /([A-Za-z](?:[A-Za-z' .-]*[A-Za-z])?)/;

/** Latin in Urdu text, «Al-Fatihah» or the verb form «IV», in the font and size of Latin labels. */
function drawnPart(text: string, font: ReadingFont, fontSize: number): ReactNode {
  const parts = text.split(latinWords);
  if (parts.length === 1) return drawnUrdu(text, font, fontSize);
  const latin = { ...latinInUrdu, fontSize: fontSize / font.scale };
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <InlineText key={index} style={latin}>
        {part}
      </InlineText>
    ) : (
      <Fragment key={index}>{drawnUrdu(part, font, fontSize)}</Fragment>
    ),
  );
}

/** On iOS the signs a font lacks come from another font piece by piece (see splitAtMissing). */
function drawnUrdu(text: string, font: ReadingFont, fontSize: number): ReactNode {
  const drawn = drawnText(text, font.family);
  if (!isIOS || !font.missing) return drawn;
  const pieces = splitAtMissing(drawn, font.missing);
  if (pieces.length === 1) return drawn;
  // The size in which the other font's letters are as large as this font's.
  const other = { fontFamily: completeFont.family, fontSize: fontSize / font.scale };
  return pieces.map((piece, index) =>
    index % 2 === 1 ? (
      <InlineText key={index} style={other}>
        {piece}
      </InlineText>
    ) : (
      piece
    ),
  );
}

function drawnChildren(children: ReactNode, fontFamily = '', fontSize: number) {
  const font = familyFonts.get(fontFamily);
  return font
    ? Children.map(children, (part) =>
        typeof part === 'string' ? drawnPart(part, font, fontSize) : part,
      )
    : children;
}

/**
 * Android has only the regular face of a bundled font and sets bold text in the system's Naskh. That
 * suits the default Noto Naskh; a text in any other font keeps its font and stays regular, as on iOS.
 */
const regularOnly = new Set(
  readingFonts
    .map((font) => font.family)
    .filter((family) => !isIOS && family !== completeFont.family),
);

/**
 * Every text of the app. It follows the phone's text size setting as far as the layouts allow:
 * controls that share a row (`control`) grow less, so that none is pushed off the screen. The Quran
 * text and the translation can be enlarged further in Settings. A text in a reading font gets its
 * padding and margins here (see lineRoom, sideRoom); put it in a View to give it others.
 */
export function Text({
  control = false,
  maxScale = control ? maxControlScale : maxTextScale,
  style,
  children,
  ...props
}: TextProps & { control?: boolean; maxScale?: number; ref?: Ref<NativeText> }) {
  const { flat, size, sizes } = useTextSize(style, maxScale);
  return (
    <NativeText
      allowFontScaling={false}
      style={[
        style,
        sizes,
        regularOnly.has(flat.fontFamily ?? '') && { fontWeight: 'normal' },
        lineRoom(flat, sizes),
        sideRoom(flat, size),
      ]}
      {...props}
    >
      {drawnChildren(children, flat.fontFamily, size)}
    </NativeText>
  );
}

/**
 * A single Quranic word in a text only as wide as the word (a word block, a chip), inside a button,
 * which takes the touches. iOS moves a sign that would start outside the text back over the letters
 * («أَلِيمٌۢ»), so there the word gets a space's width on either side: centred text shares out the two
 * spaces after it. An IndoPak font's pause sign keeps real room, as on the web. Android needs its
 * slack after the word (see quranWordSlack); the same before it keeps the word in the middle.
 */
export function QuranWord({
  word,
  font,
  style,
  room,
}: {
  word: string;
  /** The Quran font of `style`. */
  font: ReadingFont;
  style: StyleProp<TextStyle>;
  /** Where there is less room than in a word block (see wordRoom). */
  room?: number;
}) {
  const { flat, size, sizes } = useTextSize(style, maxTextScale, room);
  return (
    <NativeText
      allowFontScaling={false}
      style={[
        style,
        sizes,
        { textAlign: 'center', pointerEvents: 'none' },
        lineRoom(flat, sizes),
        isIOS
          ? sideRoom(flat, size, font.metrics.space * size, quranWordEndRoom(word, font) * size)
          : { marginHorizontal: -0.25 * size },
      ]}
    >
      {isIOS ? '' : quranWordSlack}
      {drawnSigns(word, font)}
      {isIOS ? '  ' : quranWordSlack}
    </NativeText>
  );
}
