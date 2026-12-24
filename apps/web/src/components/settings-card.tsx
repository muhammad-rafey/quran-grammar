import type { ReactNode } from 'react';
import { getUiStrings, type UiLanguage } from '@quran-grammar/core';

/** A card of the Settings page: one group of choices, and a message when a choice was not saved. */
export function SettingsCard({
  id,
  title,
  language,
  saveError = false,
  children,
}: {
  /** The card's name; `${id}-title` is its heading. */
  id: string;
  title: string;
  language: UiLanguage;
  saveError?: boolean;
  children: ReactNode;
}) {
  return (
    <div id={`${id}-card`} className={`settings-card ${id}-card`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
      {saveError && (
        <p className="settings-error" role="alert">
          {getUiStrings(language).preferenceError}
        </p>
      )}
    </div>
  );
}

/** A few options of which one is chosen, side by side. */
export function ChoiceRow<Value extends string>({
  labelledBy,
  options,
  value,
  onChange,
}: {
  labelledBy: string;
  options: readonly { value: Value; label: string; lang?: UiLanguage }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div className="choice-row" role="group" aria-labelledby={labelledBy}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          data-choice={option.value}
          lang={option.lang}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One option of a radio group: a card with a radio mark, its name, and a preview or notes. */
export function RadioCard({
  id,
  group,
  value,
  label,
  checked,
  describedBy,
  onChange,
  onAgain,
  children,
}: {
  /** `${id}-name` is the element with the option's name. */
  id: string;
  group: string;
  value: string;
  label: string;
  checked: boolean;
  /** Ids of the previews and notes among the children. */
  describedBy?: string;
  onChange: () => void;
  /** A click on the chosen option, which is no change. */
  onAgain?: () => void;
  children?: ReactNode;
}) {
  return (
    <label className={`font-option ${checked ? 'selected' : ''}`} data-option={value}>
      <span className="font-option-head">
        <input
          type="radio"
          name={group}
          value={value}
          checked={checked}
          aria-labelledby={`${id}-name`}
          aria-describedby={describedBy || undefined}
          onChange={onChange}
          onClick={checked ? onAgain : undefined}
        />
        <strong id={`${id}-name`}>{label}</strong>
      </span>
      {children}
    </label>
  );
}
