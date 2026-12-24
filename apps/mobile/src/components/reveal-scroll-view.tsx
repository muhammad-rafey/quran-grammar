import { createContext, use, useMemo, useRef, type ComponentProps } from 'react';
import { ScrollView, type View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '@/theme/tokens';

type Reveal = {
  /** Scrolls down just enough to show the whole view, or its start if it is taller than the page. */
  show: (view: View | null) => void;
  toTop: () => void;
};

const RevealContext = createContext<Reveal>({ show: () => undefined, toTop: () => undefined });

/** Moves the RevealScrollView around the component; does nothing without one. */
export const useReveal = () => use(RevealContext);

/** A page that can bring its next step into view when that lies below the screen. */
export function RevealScrollView({ children, ...props }: ComponentProps<typeof ScrollView>) {
  const page = useRef<ScrollView>(null);
  // React Native's type for innerViewRef leaves out null.
  const content = useRef<View>(null!);
  const screen = useRef({ top: 0, height: 0 });
  // The page reaches behind the system's bar at the bottom, where nothing can be tapped.
  const { bottom } = useSafeAreaInsets();
  const reveal = useMemo<Reveal>(
    () => ({
      show: (view) => {
        if (!view || !content.current) return;
        view.measureLayout(content.current, (_x, y, _width, height) => {
          const { top } = screen.current;
          const visible = screen.current.height - bottom;
          const target = Math.min(y + height + spacing.lg - visible, y - spacing.lg);
          if (target > top) page.current?.scrollTo({ y: target, animated: true });
        });
      },
      toTop: () => page.current?.scrollTo({ y: 0, animated: false }),
    }),
    [bottom],
  );
  return (
    <RevealContext value={reveal}>
      <ScrollView
        {...props}
        ref={page}
        innerViewRef={content}
        onLayout={(event) => {
          screen.current.height = event.nativeEvent.layout.height;
        }}
        onScroll={(event) => {
          screen.current.top = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
      >
        {children}
      </ScrollView>
    </RevealContext>
  );
}
