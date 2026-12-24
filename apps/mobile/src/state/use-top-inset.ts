import { Dimensions, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** iPadOS shows an app in a window if the reader likes. */
const hasWindows =
  Platform.OS === 'ios' && Platform.isPad && Number.parseInt(Platform.Version, 10) >= 26;
/**
 * The three buttons of such a window lie over the first lines of the app. This is the space that
 * UIKit keeps free for them below the safe area
 * (`edgeInsets(for: .safeArea(cornerAdaptation: .vertical))`).
 */
const windowButtons = 43;

/** The space above the top bar of a screen. */
export function useTopInset() {
  const { top } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  if (!hasWindows) return top;
  // Shorter and longer side: after a turn the screen's can still be the old ones.
  const screen = Dimensions.get('screen');
  const inWindow =
    Math.min(width, height) < Math.min(screen.width, screen.height) ||
    Math.max(width, height) < Math.max(screen.width, screen.height);
  return inWindow ? top + windowButtons : top;
}
