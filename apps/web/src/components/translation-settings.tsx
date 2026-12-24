import {
  getUiStrings,
  previewAyah,
  textSample,
  translationEditions,
  translationText,
  type StudyData,
  type UiLanguage,
} from '@quran-grammar/core';
import { useUrduText } from '../urdu-text';
import { RadioCard, SettingsCard } from './settings-card';

interface Props {
  language: UiLanguage;
  /** The loaded chapter; one of its ayahs previews each translation (absent while loading). */
  study: StudyData | null;
  translationId: string;
  onChange: (id: string) => void;
  saveError: boolean;
}

/** Settings card: one radio per Urdu translation, each previewing its own text of an ayah. */
export function TranslationSettings({
  language,
  study,
  translationId,
  onChange,
  saveError,
}: Props) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  const preview = previewAyah(study);
  return (
    <SettingsCard id="translation" title={ui.translator} language={language} saveError={saveError}>
      <p className="settings-help">{ui.translatorHelp}</p>
      <div className="font-options" role="radiogroup" aria-labelledby="translation-title">
        {translationEditions.map((edition) => {
          const id = `translation-${edition.id}`;
          const sample = textSample(translationText(preview?.ayah.translations, edition.id));
          return (
            <RadioCard
              key={edition.id}
              id={id}
              group="translation"
              value={edition.id}
              label={language === 'ur' ? edition.nameUrdu : edition.nameEnglish}
              checked={edition.id === translationId}
              describedBy={sample && `${id}-preview`}
              onChange={() => onChange(edition.id)}
            >
              {sample && (
                <span className="font-preview" id={`${id}-preview`}>
                  <span className="sr-only">{`${ui.fontPreview}: `}</span>
                  <span className="font-preview-text translation-preview" lang="ur" dir="rtl">
                    {urdu(sample)}
                  </span>
                </span>
              )}
            </RadioCard>
          );
        })}
      </div>
    </SettingsCard>
  );
}
