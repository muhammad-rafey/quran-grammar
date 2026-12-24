export type AyahLocation = { surah: number; ayah: number };

/** A saved "2:255", or null when it is anything else. */
export function parseAyahLocation(value: unknown): AyahLocation | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,2}:[1-9]\d{0,2}$/.test(value)) return null;
  const [surah, ayah] = value.split(':').map(Number);
  return surah > 114 ? null : { surah, ayah };
}

/** Parse occurrence links strictly before they can select a chapter or request data. */
export function parseWordLocation(value: unknown): {
  surah: number;
  ayah: number;
  position: number;
} | null {
  if (
    typeof value !== 'string' ||
    value.trim() !== value ||
    !/^[1-9]\d{0,2}:[1-9]\d{0,2}:[1-9]\d{0,2}$/.test(value)
  )
    return null;
  const [surah, ayah, position] = value.split(':').map(Number);
  if (surah > 114) return null;
  return { surah, ayah, position };
}
