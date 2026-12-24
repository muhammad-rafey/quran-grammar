import { useEffect, useState } from 'react';

/** The stored value, or undefined where the browser gives no access to its storage. */
function read<Value>(key: string, parse: (stored: string | null) => Value): Value | undefined {
  try {
    return parse(localStorage.getItem(key));
  } catch {
    return undefined;
  }
}

/**
 * A choice of the reader, kept in this browser. Other open tabs follow at once, and so does a page
 * that the browser's Back button brings back as it was left: otherwise each would go on with its
 * old choices, and write them over the new ones with its next change.
 *
 * `parse` has to accept anything, also null; `serialize` returns null for "nothing chosen".
 */
export function useSetting<Value>(
  key: string,
  parse: (stored: string | null) => Value,
  serialize: (value: Value) => string | null = String,
) {
  const [value, setValue] = useState(() => read(key, parse) ?? parse(null));
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    const again = () => {
      const stored = read(key, parse);
      if (stored !== undefined) setValue(stored);
    };
    const changedElsewhere = (event: StorageEvent) => {
      // Without a key, everything was deleted.
      if (event.key === key || event.key === null) again();
    };
    const shownAgain = (event: PageTransitionEvent) => {
      if (event.persisted) again();
    };
    window.addEventListener('storage', changedElsewhere);
    window.addEventListener('pageshow', shownAgain);
    return () => {
      window.removeEventListener('storage', changedElsewhere);
      window.removeEventListener('pageshow', shownAgain);
    };
  }, [key, parse]);

  /** The choice applies at once, even if it cannot be saved. */
  const change = (next: Value) => {
    setValue(next);
    try {
      const stored = serialize(next);
      if (stored === null) localStorage.removeItem(key);
      else localStorage.setItem(key, stored);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  };

  return { value, change, saveError };
}
