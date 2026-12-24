import { useRef, type ComponentProps, type RefObject } from 'react';
import { Search, X } from 'lucide-react';
import { getUiStrings, type UiLanguage } from '@quran-grammar/core';

const arabicScript = /[؀-ۿ]/;

/** Latin typed in the Urdu interface reads left to right, Arabic script right to left. */
function queryDirection(query: string, fallback: 'ltr' | 'rtl') {
  const first = /[a-zÀ-ɏ]|[؀-ۿ]/i.exec(query)?.[0];
  return !first ? fallback : arabicScript.test(first) ? 'rtl' : 'ltr';
}

/** The search box of the Surah, ayah and topic lists, with a button that clears it. */
export function SearchField({
  language,
  label,
  value,
  onChange,
  input: givenRef,
  ...attributes
}: {
  language: UiLanguage;
  /** Spoken name of the box. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  input?: RefObject<HTMLInputElement | null>;
} & Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'dir' | 'className' | 'ref'>) {
  const ownRef = useRef<HTMLInputElement>(null);
  const input = givenRef ?? ownRef;
  const urdu = language === 'ur';
  return (
    <label className="search-field">
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        {...attributes}
        ref={input}
        // Also digits, such as 2:255: they would sit low in a Nastaliq font.
        className={urdu && value && !arabicScript.test(value) ? 'latin' : undefined}
        dir={queryDirection(value, urdu ? 'rtl' : 'ltr')}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          className="icon-button"
          aria-label={getUiStrings(language).clearSearch}
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}
