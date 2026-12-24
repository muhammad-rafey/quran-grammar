import { Minus, Plus } from 'lucide-react';
import {
  canStepTextSize,
  defaultTextSize,
  formatPercent,
  getUiStrings,
  previewAyah,
  quranSample,
  stepTextSize,
  textSizePercent,
  translationText,
  type ReadingFont,
  type StudyData,
  type TextSizeRole,
  type TextSizes,
  type UiLanguage,
} from '@quran-grammar/core';
import { useUrduText } from '../urdu-text';
import { SettingsCard } from './settings-card';

/** Words of the ayah shown in the preview. */
const previewWords = 12;

interface Props {
  language: UiLanguage;
  /** The loaded chapter; one of its ayahs is the preview (absent while loading). */
  study: StudyData | null;
  quranFont: ReadingFont;
  translationId: string;
  sizes: TextSizes;
  onChange: (change: Partial<TextSizes>) => void;
  saveError: boolean;
}

/**
 * Settings card: − / + steps for the Quran text and the ayah translation (see core text-size.ts),
 * a reset, and a live preview of an ayah of the chapter in the selected font and translation.
 * The preview is sized by the same CSS variables as the study text (use-text-size.ts).
 */
export function TextSizeSettings({
  language,
  study,
  quranFont,
  translationId,
  sizes,
  onChange,
  saveError,
}: Props) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  const preview = previewAyah(study);
  const arabic = quranSample(preview?.words ?? [], quranFont, previewWords);
  const translation = translationText(preview?.ayah.translations, translationId);
  const rows: { role: TextSizeRole; label: string }[] = [
    { role: 'quran', label: ui.quranTextSize },
    { role: 'translation', label: ui.translationTextSize },
  ];
  return (
    <SettingsCard id="text-size" title={ui.textSize} language={language} saveError={saveError}>
      <p className="settings-help">{ui.textSizeHelp}</p>
      <div className="text-size-rows" role="group" aria-labelledby="text-size-title">
        {rows.map(({ role, label }) => {
          const size = sizes[role];
          const id = `text-size-${role}`;
          return (
            <div className="text-size-row" key={role} data-text-size={role}>
              <span className="text-size-label" id={`${id}-label`}>
                {label}
              </span>
              <div className="text-size-stepper">
                <button
                  type="button"
                  data-step="smaller"
                  aria-label={`${ui.smaller}: ${label}`}
                  // Not `disabled`, which would take the focus from the button at the last step.
                  aria-disabled={!canStepTextSize(size, -1)}
                  onClick={() => onChange({ [role]: stepTextSize(size, -1) })}
                >
                  <Minus size={20} aria-hidden="true" />
                </button>
                <output
                  className="text-size-value"
                  id={`${id}-value`}
                  aria-labelledby={`${id}-label ${id}-value`}
                  aria-live="polite"
                >
                  {formatPercent(textSizePercent(size), language)}
                </output>
                <button
                  type="button"
                  data-step="larger"
                  aria-label={`${ui.larger}: ${label}`}
                  aria-disabled={!canStepTextSize(size, 1)}
                  onClick={() => onChange({ [role]: stepTextSize(size, 1) })}
                >
                  <Plus size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {preview && (
        <div className="text-size-preview" aria-label={ui.fontPreview} role="group">
          <p className="text-size-preview-arabic arabic" lang="ar" translate="no" dir="rtl">
            {arabic}
          </p>
          {translation && (
            <p className="text-size-preview-translation" lang="ur" dir="rtl">
              {urdu(translation)}
            </p>
          )}
        </div>
      )}
      <button
        type="button"
        className="action quiet"
        aria-disabled={sizes.quran === defaultTextSize && sizes.translation === defaultTextSize}
        onClick={() => onChange({ quran: defaultTextSize, translation: defaultTextSize })}
      >
        {ui.resetTextSize}
      </button>
    </SettingsCard>
  );
}
