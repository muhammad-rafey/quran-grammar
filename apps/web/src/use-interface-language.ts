import { useEffect } from 'react';
import { isUiLanguage, type UiLanguage } from '@quran-grammar/core';
import { useSetting } from './use-setting';

const parse = (stored: string | null): UiLanguage => (isUiLanguage(stored) ? stored : 'en');

/** Settings → Interface language. Also read by the inline script in index.html. */
export function useInterfaceLanguage() {
  const {
    value: language,
    change: changeLanguage,
    saveError,
  } = useSetting('quran-grammar.ui-language', parse);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr';
  }, [language]);

  return { language, changeLanguage, saveError };
}
