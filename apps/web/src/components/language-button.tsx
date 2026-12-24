import { getUiStrings, type UiLanguage } from '@quran-grammar/core';

/** The other interface language, in the header of every page; Settings has both. */
export function LanguageButton({
  language,
  changeLanguage,
}: {
  language: UiLanguage;
  changeLanguage: (language: UiLanguage) => void;
}) {
  const other = language === 'ur' ? 'en' : 'ur';
  return (
    <button
      type="button"
      className="action quiet language-button"
      lang={other}
      onClick={() => changeLanguage(other)}
    >
      {getUiStrings(other)[other === 'ur' ? 'urdu' : 'english']}
    </button>
  );
}
