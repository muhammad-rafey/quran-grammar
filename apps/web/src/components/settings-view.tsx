import { getUiStrings, type StudyData } from '@quran-grammar/core';
import type { useFonts } from '../use-fonts';
import type { useInterfaceLanguage } from '../use-interface-language';
import type { ReadingLayout, useReadingLayout } from '../use-reading-layout';
import type { useTextSize } from '../use-text-size';
import type { useTheme } from '../use-theme';
import type { useTranslationChoice } from '../use-translation';
import { FontSettings } from './font-settings';
import { ChoiceRow, SettingsCard } from './settings-card';
import { TextSizeSettings } from './text-size-settings';
import { TranslationSettings } from './translation-settings';

/** The Settings page, in the same order as in the phone apps. */
export function SettingsView({
  study,
  interfaceLanguage: { language, changeLanguage, saveError },
  theme,
  readingLayout,
  translation,
  textSize,
  fonts,
}: {
  /** The loaded chapter; one of its ayahs shows the choices (absent while loading). */
  study: StudyData | null;
  interfaceLanguage: ReturnType<typeof useInterfaceLanguage>;
  theme: ReturnType<typeof useTheme>;
  readingLayout: ReturnType<typeof useReadingLayout>;
  translation: ReturnType<typeof useTranslationChoice>;
  textSize: ReturnType<typeof useTextSize>;
  fonts: ReturnType<typeof useFonts>;
}) {
  const ui = getUiStrings(language);
  const layoutSwitches: { key: keyof ReadingLayout; label: string; help: string }[] = [
    { key: 'grammar', label: ui.showGrammarAnalysis, help: ui.showGrammarAnalysisHelp },
    { key: 'translation', label: ui.showTranslation, help: ui.showTranslationHelp },
  ];
  return (
    <section
      className="settings-view ui"
      dir={language === 'ur' ? 'rtl' : 'ltr'}
      lang={language}
      aria-label={ui.settings}
    >
      <h1 className="page-title">{ui.settings}</h1>
      <SettingsCard
        id="language"
        title={ui.interfaceLanguage}
        language={language}
        saveError={saveError}
      >
        <ChoiceRow
          labelledBy="language-title"
          options={[
            { value: 'en', label: ui.english, lang: 'en' },
            { value: 'ur', label: ui.urdu, lang: 'ur' },
          ]}
          value={language}
          onChange={changeLanguage}
        />
        <p className="settings-help">{ui.languageHelp}</p>
      </SettingsCard>
      <SettingsCard id="theme" title={ui.theme} language={language} saveError={theme.saveError}>
        <ChoiceRow
          labelledBy="theme-title"
          options={[
            { value: 'system', label: ui.themeSystem },
            { value: 'light', label: ui.themeLight },
            { value: 'dark', label: ui.themeDark },
          ]}
          value={theme.theme}
          onChange={theme.changeTheme}
        />
        <p className="settings-help">{ui.themeHelp}</p>
      </SettingsCard>
      <SettingsCard
        id="layout"
        title={ui.readingLayout}
        language={language}
        saveError={readingLayout.saveError}
      >
        <p className="settings-help">{ui.readingLayoutHelp}</p>
        {layoutSwitches.map(({ key, label, help }) => (
          <div key={key} className="layout-switch">
            <label className="switch-row">
              <span>{label}</span>
              <input
                type="checkbox"
                role="switch"
                data-layout={key}
                aria-describedby={`layout-${key}-help`}
                checked={readingLayout.layout[key]}
                onChange={(event) => readingLayout.changeLayout({ [key]: event.target.checked })}
              />
              <span className="switch-track" aria-hidden="true" />
            </label>
            <p className="settings-help" id={`layout-${key}-help`}>
              {help}
            </p>
          </div>
        ))}
      </SettingsCard>
      <TranslationSettings
        language={language}
        study={study}
        translationId={translation.translationId}
        onChange={translation.changeTranslation}
        saveError={translation.saveError}
      />
      <TextSizeSettings
        language={language}
        study={study}
        quranFont={fonts.quranFont}
        translationId={translation.translationId}
        sizes={textSize.textSizes}
        onChange={textSize.changeTextSize}
        saveError={textSize.saveError}
      />
      <FontSettings
        language={language}
        study={study}
        chosen={fonts.chosen}
        problems={fonts.problems}
        translationId={translation.translationId}
        onChange={fonts.changeFont}
        saveError={fonts.saveError}
      />
      <SettingsCard id="about" title={ui.about} language={language}>
        <p className="settings-help">
          <span>{`${ui.grammarSource}: `}</span>
          <a lang="en" href="https://corpus.quran.com" target="_blank" rel="noopener noreferrer">
            Quranic Arabic Corpus
          </a>
        </p>
        <p className="settings-help">
          <span>{`${ui.translationSource}: `}</span>
          <a lang="en" href="https://quran.com" target="_blank" rel="noopener noreferrer">
            Quran.com
          </a>
        </p>
        <a className="action quiet" href="/privacy">
          {ui.privacyPolicy}
        </a>
        <a className="action quiet" href="/support">
          {ui.support}
        </a>
      </SettingsCard>
    </section>
  );
}
