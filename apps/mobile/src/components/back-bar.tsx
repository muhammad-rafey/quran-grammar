import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useNavigation, useRoute } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/app-icon';
import { Text } from '@/components/text';
import { useInterface } from '@/state/preferences-provider';
import { backArrow } from '@/state/back-navigation';
import { useTopInset } from '@/state/use-top-inset';
import { raisedEdge } from '@/theme/raised-edge';
import { lineEndSlack, radius, spacing } from '@/theme/tokens';
import { themed, useTheme } from '@/theme/theme';

/** iOS opens a page from the word sheet as another sheet, which begins below the status bar. */
function useInSheet(): boolean {
  const navigation = useNavigation();
  const { key } = useRoute();
  const [inSheet] = useState(() => {
    if (Platform.OS !== 'ios') return false;
    const routes = navigation.getState()?.routes ?? [];
    const position = routes.findIndex((route) => route.key === key);
    return routes.slice(0, position).some((route) => route.name === 'word/[id]');
  });
  return inSheet;
}

/**
 * The top bar of a pushed practice-flow screen (topic, quiz): a large Back button (arrow + label in
 * the interface language, on the reading-start side) and the screen title. It stays above the
 * scrolling content, so Back is always in view. `onBack` is the same function the Android back
 * button runs (useStackBack).
 */
export function BackBar({ onBack, title }: { onBack: () => void; title?: string }) {
  const { ui, labelText, controlRow, isUrdu } = useInterface();
  const { colors } = useTheme();
  const styles = barStyles(colors);
  const insets = useSafeAreaInsets();
  const topInset = useTopInset();
  const inSheet = useInSheet();
  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: inSheet ? 0 : topInset,
          // The bar reaches the edges of the screen, past the side margins from app/_layout.tsx.
          marginLeft: -insets.left,
          marginRight: -insets.right,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={[controlRow, styles.content]}>
        <Pressable
          testID="back-button"
          accessibilityRole="button"
          accessibilityLabel={ui.back}
          onPress={onBack}
          hitSlop={6}
          style={({ pressed }) => [
            controlRow,
            styles.button,
            raisedEdge(pressed, 3, { minHeight: 48 }),
            pressed && { backgroundColor: colors.lime },
          ]}
        >
          <AppIcon name={backArrow(isUrdu)} size={22} />
          <Text control style={[labelText(17), styles.label]}>
            {ui.back}
            {lineEndSlack}
          </Text>
        </Pressable>
        {title ? (
          <Text
            control
            accessibilityRole="header"
            numberOfLines={1}
            style={[labelText(17), styles.title]}
          >
            {title}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const barStyles = themed(
  (colors) =>
    ({
      bar: {
        backgroundColor: colors.paper,
        borderBottomWidth: 1,
        borderColor: colors.border,
      },
      content: {
        gap: spacing.md,
        minHeight: 64,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        width: '100%',
        maxWidth: 760,
        alignSelf: 'center',
      },
      button: {
        gap: spacing.sm,
        minWidth: 48,
        paddingHorizontal: spacing.lg,
        justifyContent: 'center',
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colors.edge,
        backgroundColor: colors.wash,
      },
      label: { color: colors.primary, fontWeight: '700' },
      title: { flex: 1, fontWeight: '600' },
    }) as const,
);
