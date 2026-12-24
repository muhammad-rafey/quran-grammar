import { useSetting } from './use-setting';

export interface ReadingLayout {
  /** Word-by-word grammar blocks (meaning + word type). Off = continuous Quranic text. */
  readonly grammar: boolean;
  /** Urdu translation under each ayah. */
  readonly translation: boolean;
}

const defaults: ReadingLayout = { grammar: true, translation: true };

function parse(stored: string | null): ReadingLayout {
  try {
    const layout: unknown = JSON.parse(stored || 'null');
    if (typeof layout !== 'object' || layout === null) return defaults;
    const { grammar, translation } = layout as Record<string, unknown>;
    return {
      grammar: typeof grammar === 'boolean' ? grammar : defaults.grammar,
      translation: typeof translation === 'boolean' ? translation : defaults.translation,
    };
  } catch {
    return defaults;
  }
}

/** The two switches of Settings → Reading layout. */
export function useReadingLayout() {
  const {
    value: layout,
    change,
    saveError,
  } = useSetting('quran-grammar.reading-layout', parse, JSON.stringify);
  const changeLayout = (next: Partial<ReadingLayout>) => change({ ...layout, ...next });
  return { layout, changeLayout, saveError };
}
