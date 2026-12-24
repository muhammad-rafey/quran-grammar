import { translationIds } from './translations';
import type { StudyData } from './types';

type UnknownRecord = Record<string, unknown>;
const record = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 20_000;
const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const fields = (value: UnknownRecord, names: string[]) => names.every((name) => text(value[name]));
/** May be empty: source-only words have no dictionary note, segment gloss or root meaning. */
const optional = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 20_000;
const optionalFields = (value: UnknownRecord, names: string[]) =>
  names.every((name) => optional(value[name]));
const array = (value: unknown): value is unknown[] =>
  Array.isArray(value) && value.length <= 10_000;
const stringArray = (value: unknown): value is string[] => array(value) && value.every(text);
const unique = (values: unknown[]) => new Set(values).size === values.length;
const positions = new Set(['noun', 'adjective', 'verb', 'particle', 'pronoun']);

/** Validate downloaded data before rendering; also catches broken editorial relationships. */
export function isStudyData(value: unknown): value is StudyData {
  if (!record(value) || value.schemaVersion !== 1 || !record(value.surah)) return false;
  const surah = value.surah;
  if (
    !integer(surah.number) ||
    surah.number > 114 ||
    !fields(surah, ['nameUrdu', 'nameArabic']) ||
    !integer(surah.ayahCount) ||
    !integer(surah.wordCount)
  )
    return false;
  if (
    !array(value.words) ||
    value.words.length !== surah.wordCount ||
    !array(value.ayahs) ||
    value.ayahs.length !== surah.ayahCount ||
    !array(value.rules) ||
    value.rules.length === 0 ||
    !record(value.roots) ||
    !record(value.verbForms)
  )
    return false;

  const words = value.words;
  const ayahs = value.ayahs;
  const rules = value.rules;
  for (const rule of rules) {
    if (!record(rule) || !fields(rule, ['id', 'titleUrdu', 'explanationUrdu', 'exampleUrdu']))
      return false;
  }
  // Lookups by id, root and ayah: the longest lesson has 6,116 words, too many to scan for each one.
  const ruleIds = new Set(rules.map((rule) => (rule as UnknownRecord).id));
  if (ruleIds.size !== rules.length) return false;
  for (const root of Object.values(value.roots)) {
    if (!record(root) || !optionalFields(root, ['meaningUrdu', 'noteUrdu'])) return false;
  }
  for (const verb of Object.values(value.verbForms)) {
    if (
      !record(verb) ||
      !fields(verb, ['formUrdu', 'past']) ||
      !optionalFields(verb, ['baabUrdu', 'present', 'pattern', 'noteUrdu'])
    )
      return false;
  }
  for (const word of words) {
    if (
      !record(word) ||
      !fields(word, [
        'id',
        'arabic',
        'posUrdu',
        'morphologyUrdu',
        'syntaxUrdu',
      ]) ||
      // Quran.com's Urdu word-by-word has a few gaps; those meanings are empty.
      !(word.arabicIndoPak === undefined || text(word.arabicIndoPak)) ||
      !optional(word.meaningUrdu) ||
      !optional(word.dictionaryUrdu) ||
      !integer(word.ayah) ||
      word.ayah > surah.ayahCount ||
      !integer(word.position) ||
      word.id !== `${surah.number}:${word.ayah}:${word.position}` ||
      !positions.has(word.pos as string) ||
      !(word.root === null || text(word.root)) ||
      !(word.lemma === null || text(word.lemma)) ||
      !array(word.segments) ||
      word.segments.length === 0 ||
      !stringArray(word.ruleIds) ||
      !unique(word.ruleIds) ||
      !word.ruleIds.every((id) => ruleIds.has(id))
    )
      return false;
    if (
      !word.segments.every(
        (segment) =>
          record(segment) &&
          fields(segment, ['arabic', 'roleUrdu']) &&
          optional(segment.meaningUrdu),
      )
    )
      return false;
    if (word.root !== null && !Object.hasOwn(value.roots, word.root)) return false;
    if ((word.pos === 'particle' || word.pos === 'pronoun') && word.root !== null) return false;
    if ((word.pos === 'verb') !== Object.hasOwn(value.verbForms, word.id as string)) return false;
  }
  const wordsById = new Map<unknown, UnknownRecord>();
  const wordsByAyah = new Map<unknown, UnknownRecord[]>();
  const usedRoots = new Set<unknown>();
  for (const word of words as UnknownRecord[]) {
    wordsById.set(word.id, word);
    usedRoots.add(word.root);
    const ayahWords = wordsByAyah.get(word.ayah);
    if (ayahWords) ayahWords.push(word);
    else wordsByAyah.set(word.ayah, [word]);
  }
  if (wordsById.size !== words.length) return false;
  if (Object.keys(value.roots).some((root) => !usedRoots.has(root))) return false;
  if (Object.keys(value.verbForms).some((id) => wordsById.get(id)?.pos !== 'verb')) return false;
  const phraseIds: string[] = [];
  for (const [index, ayah] of ayahs.entries()) {
    if (
      !record(ayah) ||
      ayah.number !== index + 1 ||
      // Every ayah carries every offered translation, in catalog order.
      !record(ayah.translations) ||
      Object.keys(ayah.translations).join('|') !== translationIds.join('|') ||
      !Object.values(ayah.translations).every(text) ||
      !array(ayah.phrases)
    )
      return false;
    const ayahWords = wordsByAyah.get(ayah.number);
    if (!ayahWords?.every((word, position) => word.position === position + 1)) return false;
    for (const phrase of ayah.phrases) {
      if (
        !record(phrase) ||
        !fields(phrase, ['id', 'labelUrdu', 'explanationUrdu']) ||
        !stringArray(phrase.wordIds) ||
        !phrase.wordIds.length ||
        !unique(phrase.wordIds) ||
        !phrase.wordIds.every((id) => wordsById.get(id)?.ayah === ayah.number)
      )
        return false;
      phraseIds.push(phrase.id as string);
    }
  }
  return unique(phraseIds);
}
