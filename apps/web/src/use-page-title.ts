import { useEffect } from 'react';
import { getUiStrings, type UiLanguage } from '@quran-grammar/core';

/** The name of the app, of the page, and of the quiz or the topic that is open above it. */
const names: { app?: string; page?: string; above?: string } = {};

/**
 * After all effects of the same change: one of them makes the new entry in the list of the browser's
 * Back button, and this title belongs to it, not to the entry before.
 */
const showTitle = () =>
  queueMicrotask(() => {
    document.title = [names.above ?? names.page, names.app].filter(Boolean).join(' · ');
  });

/** The title of the tab, and of its entry in the list of the browser's Back button. */
export function usePageTitle(
  name: string | null | undefined,
  language: UiLanguage,
  level: 'page' | 'above' = 'above',
) {
  useEffect(() => {
    if (!name) return;
    names.app = getUiStrings(language).appName;
    names[level] = name;
    showTitle();
    return () => {
      names[level] = undefined;
      showTitle();
    };
  }, [name, language, level]);
}
