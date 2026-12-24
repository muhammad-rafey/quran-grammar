import type { CSSProperties } from 'react';
import {
  fontsForRole,
  formatCount,
  getUiStrings,
  previewAyah,
  quranSample,
  textSample,
  translationText,
  type FontRole,
  type ReadingFont,
  type StudyData,
  type UiLanguage,
} from '@quran-grammar/core';
import { drawnUrdu } from '../urdu-text';
import { fontStack, quranLine, urduLine, type FontProblem } from '../use-fonts';
import { RadioCard, SettingsCard } from './settings-card';

interface Props {
  language: UiLanguage;
  /** The loaded chapter; one of its ayahs is the preview text (absent while loading). */
  study: StudyData | null;
  chosen: Readonly<Record<FontRole, ReadingFont>>;
  /** Of chosen fonts that have not arrived, by id. */
  problems: Readonly<Record<string, FontProblem | null>>;
  /** The Urdu fonts preview this translation of the ayah. */
  translationId: string;
  onChange: (role: FontRole, id: string) => void;
  saveError: boolean;
}

/** The registry's note about characters drawn by a fallback font, if any. */
const coverageNote = (font: ReadingFont, language: UiLanguage) =>
  (language === 'ur' && font.coverageNoteUrdu) || font.coverageNote;

function previewStyle(font: ReadingFont): CSSProperties {
  const style = { fontFamily: fontStack(font) };
  if (font.role === 'urdu')
    return { ...style, fontSize: `${17 * font.scale}px`, lineHeight: urduLine(font) };
  // The padding has the signs that stand outside of the lines.
  const { height, shift } = quranLine(font);
  return {
    ...style,
    fontSize: `${26 * font.scale}px`,
    lineHeight: height,
    paddingBlock: `${Math.max(0, -shift)}em`,
  };
}

/** Settings card with one radio group per role; each option previews its own font. */
export function FontSettings({
  language,
  study,
  chosen,
  problems,
  translationId,
  onChange,
  saveError,
}: Props) {
  const ui = getUiStrings(language);
  const preview = previewAyah(study);
  const groups: {
    role: FontRole;
    title: string;
    sample: (font: ReadingFont) => string;
  }[] = [
    {
      role: 'quran',
      title: ui.quranFont,
      // Each Quran option previews the text it will show (IndoPak fonts: the IndoPak text).
      sample: (font) => quranSample(preview?.words ?? [], font),
    },
    {
      role: 'urdu',
      title: ui.urduFont,
      // An ayah without the selected translation is previewed with its word meanings instead.
      sample: () =>
        textSample(
          translationText(preview?.ayah.translations, translationId) ||
            (preview?.words ?? []).map((word) => word.meaningUrdu).join('، '),
        ),
    },
  ];

  return (
    <SettingsCard id="fonts" title={ui.fonts} language={language} saveError={saveError}>
      <p className="settings-help">{ui.fontsHelp}</p>
      {groups.map(({ role, title, sample }) => (
        <div key={role}>
          <h3 id={`${role}-font-title`}>{title}</h3>
          <div
            className="font-options"
            role="radiogroup"
            aria-labelledby={`${role}-font-title`}
            data-font-role={role}
          >
            {fontsForRole(role).map((font) => {
              const checked = font.id === chosen[role].id;
              const problem = checked && problems[font.id];
              const note = coverageNote(font, language);
              // A large font is not downloaded just to preview it (see webDownloadMB).
              const download = !checked && font.webDownloadMB;
              const text = download ? '' : sample(font);
              const id = `font-${font.id}`;
              return (
                <RadioCard
                  key={font.id}
                  id={id}
                  group={`${role}-font`}
                  value={font.id}
                  label={language === 'ur' ? font.labelUrdu : font.label}
                  checked={checked}
                  describedBy={[
                    text && `${id}-preview`,
                    download && `${id}-download`,
                    note && `${id}-note`,
                    problem && `${id}-problem`,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onChange={() => onChange(role, font.id)}
                  onAgain={() => problem === 'failed' && onChange(role, font.id)}
                >
                  {text && (
                    <span className="font-preview" id={`${id}-preview`}>
                      <span className="sr-only">{`${ui.fontPreview}: `}</span>
                      <span
                        className="font-preview-text"
                        lang={role === 'quran' ? 'ar' : 'ur'}
                        dir="rtl"
                        style={previewStyle(font)}
                      >
                        {role === 'urdu' ? drawnUrdu(text, font) : text}
                      </span>
                    </span>
                  )}
                  {download && (
                    <small className="font-note" id={`${id}-download`}>
                      {ui.fontDownload.replace('{size}', formatCount(download, language))}
                    </small>
                  )}
                  {note && (
                    <small className="font-note" id={`${id}-note`}>
                      {note}
                    </small>
                  )}
                  {problem && (
                    <small className="font-note" id={`${id}-problem`} role="status">
                      {problem === 'failed' ? ui.fontFailed : ui.fontLoading}
                    </small>
                  )}
                </RadioCard>
              );
            })}
          </div>
        </div>
      ))}
    </SettingsCard>
  );
}
