import type { StyleProp, TextStyle } from 'react-native';
import {
  exampleQuranText,
  spaceQuranText,
  splitAyahAtWord,
  type QuestionAyah,
} from '@quran-grammar/core';
import { InlineText, Text } from '@/components/text';
import { parseWordLocation } from '@/state/word-location';
import { useTheme } from '@/theme/theme';
import { useTypography } from '@/theme/typography';

/** An ayah with one of its words marked, as the Quran font in use writes it (see quranText). */
export function MarkedAyah({
  texts,
  wordId,
  style,
}: {
  texts: QuestionAyah;
  wordId: string;
  style?: StyleProp<TextStyle>;
}) {
  const { arabic, quranFont } = useTypography();
  const { colors } = useTheme();
  const { word, ayah } = exampleQuranText(texts, quranFont);
  const parts = splitAyahAtWord(ayah, word, parseWordLocation(wordId)?.position ?? 0);
  return (
    <Text style={[arabic, style]}>
      {parts ? (
        <>
          {parts.before ? spaceQuranText(`${parts.before} `, quranFont) : ''}
          <InlineText style={{ color: colors.primary, backgroundColor: colors.lime }}>
            {parts.word}
          </InlineText>
          {parts.after ? spaceQuranText(` ${parts.after}`, quranFont, parts.word) : ''}
        </>
      ) : (
        spaceQuranText(ayah, quranFont)
      )}
    </Text>
  );
}
