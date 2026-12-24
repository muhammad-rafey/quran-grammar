import { useEffect } from 'react';
import {
  defaultThemePreference,
  isThemePreference,
  type ThemePreference,
} from '@quran-grammar/core';
import { useSetting } from './use-setting';

/** Also read by the inline script in index.html, which applies the theme before first paint. */
const preferenceKey = 'quran-grammar.theme';

const parse = (stored: string | null): ThemePreference =>
  isThemePreference(stored) ? stored : defaultThemePreference;

/** The bars of the browser take the theme-color of index.html whose `media` applies. */
function colorBrowserBars(theme: ThemePreference) {
  const bars = document.querySelectorAll('meta[name="theme-color"]');
  (['light', 'dark'] as const).forEach((scheme, index) => {
    const media =
      theme === 'system'
        ? `(prefers-color-scheme: ${scheme})`
        : theme === scheme
          ? 'all'
          : 'not all';
    bars[index]?.setAttribute('media', media);
  });
}

/**
 * Settings → Theme. `data-theme` on <html> selects the palette in styles.css; "system" leaves it
 * to prefers-color-scheme, so an OS switch between light and dark applies without any script.
 */
export function useTheme() {
  const { value: theme, change: changeTheme, saveError } = useSetting(preferenceKey, parse);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    colorBrowserBars(theme);
  }, [theme]);

  return { theme, changeTheme, saveError };
}
