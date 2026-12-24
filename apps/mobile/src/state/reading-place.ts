import { AppState } from 'react-native';
import Storage from 'expo-sqlite/kv-store';
import { surahCatalog } from '@quran-grammar/core';
import { keepsEnding, reportError } from '@/state/error-reports';
import { parseAyahLocation, type AyahLocation } from '@/state/word-location';

/**
 * The ayah where the reader stopped, saved on the device so that the app opens there again: Android
 * ends apps that wait in the background, and restarts this one when the phone's text size changes.
 */
const key = 'quran-grammar:reading-place';
const saveDelay = 1000;

let place: AyahLocation | null = null;
let unsaved: ReturnType<typeof setTimeout> | null = null;

/** Where the study screen opens: the last ayah, or the beginning. */
export function readingPlace(): AyahLocation {
  if (!place) {
    let saved: AyahLocation | null = null;
    try {
      if (keepsEnding()) Storage.removeItemSync(key);
      saved = parseAyahLocation(Storage.getItemSync(key));
    } catch (reason) {
      reportError(reason, 'handled', 'reading-place');
    }
    place =
      saved && saved.ayah <= surahCatalog[saved.surah - 1]!.ayahCount
        ? saved
        : { surah: 1, ayah: 1 };
  }
  return place;
}

function save() {
  if (!unsaved || !place) return;
  clearTimeout(unsaved);
  unsaved = null;
  try {
    Storage.setItemSync(key, `${place.surah}:${place.ayah}`);
  } catch (reason) {
    reportError(reason, 'handled', 'reading-place');
  }
}

/** Remembers the ayah on screen; it is saved once the reader stays there or leaves the app. */
export function keepReadingPlace(next: AyahLocation) {
  const current = readingPlace();
  if (next.surah === current.surah && next.ayah === current.ayah) return;
  place = next;
  if (unsaved) clearTimeout(unsaved);
  unsaved = setTimeout(save, saveDelay);
}

AppState.addEventListener('change', (state) => {
  if (state !== 'active') save();
});
