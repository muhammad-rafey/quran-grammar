import { View, type TextProps } from 'react-native';
import { Text, useScaledSize } from '@/components/text';
import { useTypography } from '@/theme/typography';

/**
 * Arabic letters without signs, such as those of a root. The lines of a Quran font keep much room for
 * the signs above its letters, which made these sit far below the middle of their box.
 */
export function RootLetters({ size, style, ...props }: TextProps & { size: number }) {
  const { arabic, arabicText, quranFont } = useTypography();
  const text = arabicText(size);
  const { ascent, descent } = quranFont.metrics;
  // How far the middle of the letters, 0.07 em above the line they stand on, is below that of the box.
  const low = useScaledSize(text.fontSize ?? size) * ((ascent - descent) / 2 - 0.07);
  return (
    <View style={{ marginTop: -2 * low }}>
      <Text style={[arabic, text, style]} {...props} />
    </View>
  );
}
