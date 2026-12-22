/**
 * Bundled reading-font files for expo-font, keyed by the registry `family`
 * (packages/core/src/fonts.ts). One entry per family: a family shared by a Quran and an Urdu
 * registry entry (Naskh, ScheherazadeNew) is a single file. The files and their license texts are
 * also served by the web app from apps/web/public/fonts with identical bytes.
 *
 * Only openly licensed fonts belong here: app stores require the right to redistribute every file.
 * Al Qalam Quran Majeed (license 'permission') is left out until its rights holders' written
 * permission is recorded; Settings offers only fonts listed here (font-loading.ts).
 */
export const fontAssets: Record<string, number> = {
  AmiriQuran: require('../../assets/fonts/amiri-quran.ttf'),
  ScheherazadeNew: require('../../assets/fonts/scheherazade-new.ttf'),
  Naskh: require('../../assets/fonts/naskh.ttf'),
  Nastaliq: require('../../assets/fonts/nastaliq.ttf'),
  Lateef: require('../../assets/fonts/lateef.ttf'),
};
