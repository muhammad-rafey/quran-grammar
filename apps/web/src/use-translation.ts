import { resolveTranslationId } from '@quran-grammar/core';
import { useSetting } from './use-setting';

/** The selected Urdu ayah translation (Settings → Translation). */
export function useTranslationChoice() {
  const {
    value: translationId,
    change: changeTranslation,
    saveError,
  } = useSetting('quran-grammar.translation', resolveTranslationId);
  return { translationId, changeTranslation, saveError };
}
