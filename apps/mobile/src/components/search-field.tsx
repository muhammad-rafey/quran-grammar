import { Platform, Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { drawnText, useControlSizes } from '@/components/text';
import { useInterface } from '@/state/preferences-provider';
import { latinInUrdu, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/theme';

/** Latin typed in the Urdu interface reads left to right, Arabic script right to left. */
function queryIsRtl(query: string, fallback: boolean): boolean {
  const first = /[a-zÀ-ɏ]|[؀-ۿ]/i.exec(query)?.[0];
  return first ? /[؀-ۿ]/.test(first) : fallback;
}

/** The search box of the Surah, ayah and topic lists, with a button that clears it. */
export function SearchField({
  testID,
  label,
  value,
  onChangeText,
  placeholder,
  ...input
}: {
  testID: string;
  /** Spoken name of the box. */
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
} & Pick<TextInputProps, 'onSubmitEditing' | 'keyboardType' | 'returnKeyType' | 'maxLength'>) {
  const { ui, isUrdu, labelStyle, controlRow } = useInterface();
  const { colors, scheme } = useTheme();
  const rtl = queryIsRtl(value, isUrdu);
  // Also digits, such as 2:255: they would sit low in a Nastaliq font.
  const latin = isUrdu && value !== '' && !/[؀-ۿ]/.test(value);
  const text = [
    labelStyle,
    latin && [latinInUrdu, { fontSize: 16, lineHeight: 22 }],
    // On iOS a line height would push the typed text below the middle of the box.
    Platform.OS === 'ios' && { lineHeight: undefined },
  ];
  const sizes = useControlSizes(text);
  return (
    <View
      style={{
        ...controlRow,
        gap: spacing.xs,
        minHeight: 52,
        paddingHorizontal: spacing.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.paper,
      }}
    >
      <AppIcon name="search" size={18} color={colors.muted} />
      <TextInput
        // Android keeps an input's old font when the new style names none (Urdu to English).
        key={labelStyle.fontFamily}
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={drawnText(placeholder, labelStyle.fontFamily)}
        placeholderTextColor={colors.muted}
        selectionColor={colors.primary}
        keyboardAppearance={scheme}
        accessibilityLabel={label}
        allowFontScaling={false}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        {...input}
        style={[
          text,
          sizes,
          {
            flex: 1,
            minHeight: 48,
            paddingVertical: 0,
            // Android scrolls a hint that is taller than its input up, out of the middle: enlarged
            // Nastaliq needs 60 with the room its font reserves. The margins keep the box as it was.
            ...(Platform.OS === 'android' && { minHeight: 64, marginVertical: -8 }),
            textAlign: rtl ? 'right' : 'left',
            writingDirection: rtl ? 'rtl' : 'ltr',
          },
        ]}
      />
      {value ? (
        <Pressable
          testID={`${testID}-clear`}
          accessibilityRole="button"
          accessibilityLabel={ui.clearSearch}
          onPress={() => onChangeText('')}
          hitSlop={4}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <AppIcon name="close" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}
