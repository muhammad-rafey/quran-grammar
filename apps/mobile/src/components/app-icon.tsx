import type { ComponentProps } from 'react';
import { Platform, View } from 'react-native';
import { Host, Icon } from '@expo/ui';
import { useTheme } from '@/theme/theme';

const icons = {
  study: Icon.select({
    ios: 'book.closed',
    android: import('@expo/material-symbols/menu_book.xml'),
  }),
  grammar: Icon.select({
    ios: 'graduationcap',
    android: import('@expo/material-symbols/school.xml'),
  }),
  settings: Icon.select({
    ios: 'slider.horizontal.3',
    android: import('@expo/material-symbols/tune.xml'),
  }),
  down: Icon.select({
    ios: 'chevron.down',
    android: import('@expo/material-symbols/keyboard_arrow_down.xml'),
  }),
  filter: Icon.select({
    ios: 'line.3.horizontal.decrease',
    android: import('@expo/material-symbols/filter_list.xml'),
  }),
  check: Icon.select({ ios: 'checkmark', android: import('@expo/material-symbols/check.xml') }),
  close: Icon.select({ ios: 'xmark', android: import('@expo/material-symbols/close.xml') }),
  search: Icon.select({
    ios: 'magnifyingglass',
    android: import('@expo/material-symbols/search.xml'),
  }),
  spark: Icon.select({ ios: 'sparkles', android: import('@expo/material-symbols/wand_stars.xml') }),
  chevronRight: Icon.select({
    ios: 'chevron.right',
    android: import('@expo/material-symbols/chevron_right.xml'),
  }),
  chevronLeft: Icon.select({
    ios: 'chevron.left',
    android: import('@expo/material-symbols/chevron_left.xml'),
  }),
  // The Back button (back-bar.tsx): left in English, right in Urdu.
  arrowLeft: Icon.select({
    ios: 'arrow.left',
    android: import('@expo/material-symbols/arrow_back.xml'),
  }),
  arrowRight: Icon.select({
    ios: 'arrow.right',
    android: import('@expo/material-symbols/arrow_forward.xml'),
  }),
} as const;

export function AppIcon({
  name,
  color,
  size = 22,
}: {
  name: keyof typeof icons;
  /** Defaults to the theme's primary colour. */
  color?: string;
  size?: number;
}) {
  const { colors, scheme } = useTheme();
  const tint = color ?? colors.primary;
  // The native Compose host consumes touches on Android even with pointerEvents="none",
  // so a tap on the icon never reached the surrounding button. React Native's own
  // hit-testing honours pointerEvents on a plain View and passes the touch to the parent.
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      {/* Near the screen's edges iOS moved the icon out of its box to keep clear of the home bar. */}
      <Host ignoreSafeArea="all" colorScheme={scheme} style={{ width: size, height: size }}>
        <Icon name={icons[name]} color={tint} size={size} modifiers={iosTint(tint)} />
      </Host>
    </View>
  );
}

/**
 * iOS: the SF Symbol's colour as a SwiftUI `foregroundStyle` that older @expo/ui natives can read
 * too. `color` sends `{ style: { type, color } }`, while the native built into Expo Go 57.0.9 reads
 * a top-level `color`, so every icon was drawn in the default black (white in the dark theme)
 * instead of the theme colour. A plain object: the `@expo/ui/swift-ui/modifiers` helpers' module
 * loads the SwiftUI native module, which Android does not have.
 */
const iosTints = new Map<string, IconModifiers>();
function iosTint(tint: string): IconModifiers | undefined {
  if (Platform.OS !== 'ios') return undefined;
  let modifiers = iosTints.get(tint);
  if (!modifiers) {
    modifiers = [{ $type: 'foregroundStyle', styleType: 'color', color: tint }];
    iosTints.set(tint, modifiers);
  }
  return modifiers;
}
type IconModifiers = NonNullable<ComponentProps<typeof Icon>['modifiers']>;
