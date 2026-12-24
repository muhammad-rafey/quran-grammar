import { useSetting } from './use-setting';

/** Narrowest word-study panel (px). */
export const minDetailWidth = 280;
/** Narrowest Quran reading area (px). */
export const minReadingWidth = 420;

/**
 * Word-study panel width as a fraction of the space shared by both columns
 * (container width minus the gap), or null for the default stylesheet width.
 */
export type SplitWidth = number | null;

function isFraction(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1;
}

function parse(stored: string | null): SplitWidth {
  const width = Number(stored ?? NaN);
  return isFraction(width) ? width : null;
}

/** The fraction limits that keep both columns at or above their minimum widths. */
export function splitLimits(available: number) {
  if (!(available > 0)) return { min: 0, max: 1 };
  const min = Math.min(1, minDetailWidth / available);
  const max = Math.max(min, (available - minReadingWidth) / available);
  return { min, max };
}

/**
 * Both columns, for this share of the panel; the limits apply again whenever the window changes.
 * Written to the layout itself: a custom property would be inherited by every word of the text, and
 * Safari needed a third of a second for each step of the divider in Al-Baqarah.
 */
export function splitColumns(fraction: number) {
  const available = '(100% - var(--split-gap))';
  return `minmax(0, 1fr) clamp(${minDetailWidth}px, ${fraction} * ${available}, ${available} - ${minReadingWidth}px)`;
}

/** Four decimals are finer than a pixel at any realistic width and keep storage tidy. */
export function roundSplit(fraction: number) {
  return Math.round(fraction * 10000) / 10000;
}

export function clampSplit(fraction: number, available: number) {
  const { min, max } = splitLimits(available);
  return Math.min(max, Math.max(min, fraction));
}

const serialize = (split: SplitWidth) => (split === null ? null : String(split));

/** The place of the divider on wide screens. If it cannot be saved, the width still applies. */
export function useSplitWidth() {
  const { value: split, change } = useSetting('quran-grammar.split-width', parse, serialize);
  const changeSplit = (next: SplitWidth) =>
    change(next === null || !isFraction(next) ? null : roundSplit(next));
  return { split, changeSplit };
}
