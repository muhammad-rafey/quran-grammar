import { useEffect, useRef } from 'react';
import { replaceHash } from './practice-history';

const key = 'quran-grammar.reading-place';
const saveDelay = 800;

/** The ayah where the reader stopped, written like an address: `surah=2&ayah=255`. */
export function savedPlace(): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export const placeAddress = (surah: number, ayah: number) =>
  `surah=${surah}${ayah > 1 ? `&ayah=${ayah}` : ''}`;

/** Whether the address names this ayah, or the open word in it. */
function addressNames(surah: number, ayah: number, wordOpen: boolean) {
  const params = new URLSearchParams(location.hash.slice(1));
  const word = params.get('word');
  if (word && !wordOpen) return false;
  const [wordSurah, wordAyah] = word?.split(':') ?? [];
  return (
    Number(wordSurah ?? params.get('surah') ?? 1) === surah &&
    Number(wordAyah ?? params.get('ayah') ?? 1) === ayah
  );
}

/**
 * Keeps the ayah in view in the address and in this browser: a reload and the next visit open
 * there, as the phone apps do. It is kept once the reader stays at an ayah for a moment, or leaves;
 * Safari refuses more than 100 changes of the address in 30 seconds.
 */
export function useReadingPlace(
  surah: number,
  ayah: number,
  {
    loaded,
    reading,
    atExample,
    wordOpen,
  }: {
    loaded: boolean;
    /** The text is on screen, and no topic above it. */
    reading: boolean;
    /** At a word that a topic or a quiz has shown: that is not where the reader stopped. */
    atExample: boolean;
    /** A word is on screen, in the panel or the sheet: the address may name it. */
    wordOpen: boolean;
  },
) {
  const unsaved = useRef<(() => void) | null>(null);
  useEffect(() => {
    // Another chapter was chosen: until it has arrived, its ayah is not known.
    if (!loaded || atExample) unsaved.current = null;
    if (!reading) unsaved.current?.();
    if (!loaded || !reading || atExample) return;
    const save = () => {
      if (unsaved.current !== save) return;
      unsaved.current = null;
      const place = placeAddress(surah, ayah);
      if (!addressNames(surah, ayah, wordOpen)) replaceHash(`#${place}`);
      try {
        localStorage.setItem(key, place);
      } catch {
        // Without storage the next visit opens at the beginning.
      }
    };
    unsaved.current = save;
    const timer = setTimeout(save, saveDelay);
    return () => clearTimeout(timer);
  }, [surah, ayah, loaded, reading, atExample, wordOpen]);
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === 'hidden') unsaved.current?.();
    };
    // The address is already that of another entry, which has its own place.
    const goBack = () => void (unsaved.current = null);
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('popstate', goBack);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('popstate', goBack);
    };
  }, []);
}
