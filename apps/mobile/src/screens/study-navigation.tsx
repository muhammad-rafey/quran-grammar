import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/app-icon';
import { Text } from '@/components/text';
import { useInterface } from '@/state/preferences-provider';
import { floatingShadow, lineEndSlack, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/theme';

export type StudyView = 'words' | 'practice' | 'settings';

export function FloatingNavigation({
  value,
  onChange,
}: {
  value: StudyView;
  onChange: (view: StudyView) => void;
}) {
  const { ui, labelText, controlRow } = useInterface();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  // Room for the longest name ("Practice Grammar") between two icons.
  const narrow = useWindowDimensions().width < 380;
  const tabs = [
    { value: 'words', title: ui.study, icon: 'study' },
    { value: 'practice', title: ui.practiceGrammar, icon: 'grammar' },
    { value: 'settings', title: ui.settings, icon: 'settings' },
  ] as const;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        bottom: Math.max(insets.bottom, 12),
        left: insets.left + 16,
        right: insets.right + 16,
        alignItems: 'center',
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          ...controlRow,
          gap: spacing.xs,
          padding: spacing.sm,
          borderRadius: radius.pill,
          backgroundColor: colors.paper,
          borderWidth: 1,
          borderColor: colors.border,
          boxShadow: floatingShadow(colors),
          maxWidth: 380,
        }}
      >
        {tabs.map((tab) => {
          const active = value === tab.value;
          return (
            <Pressable
              key={tab.value}
              testID={`tab-${tab.value}`}
              accessibilityRole="tab"
              accessibilityLabel={tab.title}
              accessibilityState={{ selected: active }}
              onPress={() => onChange(tab.value)}
              style={({ pressed }) => ({
                ...controlRow,
                minHeight: 50,
                minWidth: narrow && !active ? 48 : 64,
                flexShrink: active ? 1 : 0,
                justifyContent: 'center',
                gap: spacing.sm,
                paddingHorizontal: active ? spacing.lg : spacing.md,
                borderRadius: radius.pill,
                backgroundColor: active
                  ? colors.lime
                  : pressed
                    ? colors.wash
                    : colors.transparent,
              })}
            >
              <AppIcon name={tab.icon} color={active ? colors.primary : colors.muted} />
              {active && (
                <Text
                  maxScale={1.15}
                  numberOfLines={1}
                  style={[
                    labelText(15),
                    { flexShrink: 1, color: colors.primary, fontWeight: '600' },
                  ]}
                >
                  {tab.title}
                  {lineEndSlack}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
