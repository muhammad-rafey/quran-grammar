import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { formatCount, getUiStrings, type UiLanguage } from '@quran-grammar/core';
import { useKeptPlace } from '../use-kept-place';
import { clickedBeside, openModal } from './modal';
import { PickerHeader, prefersSearchFocus } from './picker-dialog';
import { SearchField } from './search-field';

/**
 * The ASCII digits of a typed number; Urdu (۰-۹) and Arabic-Indic (٠-٩) digits are accepted. Of
 * "2:255" it is the ayah. No Surah has more than 286: three digits are enough for one that this
 * Surah does not have, which gets an answer.
 */
const typedDigits = (value: string) =>
  formatCount(value, 'en')
    .replace(/^.*[:.]/, '')
    .replace(/[^0-9]/g, '')
    .replace(/^0+/, '')
    .slice(0, 3);

const popoverWidth = 376;
const popoverHeight = 480;
const viewportGutter = 16;

/**
 * The ayah chip in the study toolbar. Opens a modal dialog with a number search and a dense
 * grid of ayah numbers: an anchored popover on wide screens and a bottom sheet at ≤600px.
 */
export function AyahPicker({
  language,
  ayahs,
  current,
  disabled,
  onSelect,
}: {
  language: UiLanguage;
  ayahs: number[];
  current: number;
  disabled: boolean;
  onSelect: (number: number) => void;
}) {
  const ui = getUiStrings(language);
  const direction = language === 'ur' ? 'rtl' : 'ltr';
  const id = useId();
  const [open, setOpen] = useState(false);
  const [digits, setDigits] = useState('');
  const [focusTarget, setFocusTarget] = useState(current);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  // "1" gives 1, 10-19 and 100-199.
  const shown = ayahs.filter((number) => String(number).startsWith(digits));
  const exact = ayahs.includes(Number(digits)) ? Number(digits) : undefined;
  const rovingTarget = shown.includes(focusTarget)
    ? focusTarget
    : shown.includes(current)
      ? current
      : shown[0];

  // Anchor the popover under the chip (or above it when there is more room there).
  const place = () => {
    const element = dialog.current;
    const anchor = trigger.current;
    if (!element || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const { clientWidth } = document.documentElement;
    const width = Math.min(popoverWidth, clientWidth - viewportGutter * 2);
    const preferred = direction === 'rtl' ? rect.left : rect.right - width;
    const left = Math.min(
      Math.max(preferred, viewportGutter),
      clientWidth - viewportGutter - width,
    );
    const below = innerHeight - rect.bottom - viewportGutter - 8;
    const above = rect.top - viewportGutter - 8;
    const style = element.style;
    style.setProperty('--ayah-picker-left', `${left}px`);
    style.setProperty('--ayah-picker-width', `${width}px`);
    if (below >= 320 || below >= above) {
      style.setProperty('--ayah-picker-top', `${rect.bottom + 8}px`);
      style.setProperty('--ayah-picker-bottom', 'auto');
      style.setProperty('--ayah-picker-max-height', `${Math.min(popoverHeight, below)}px`);
    } else {
      style.setProperty('--ayah-picker-top', 'auto');
      style.setProperty('--ayah-picker-bottom', `${innerHeight - rect.top + 8}px`);
      style.setProperty('--ayah-picker-max-height', `${Math.min(popoverHeight, above)}px`);
    }
  };

  useLayoutEffect(() => {
    if (!open || !dialog.current) return;
    const element = dialog.current;
    place();
    element.style.height = '';
    const close = openModal(element);
    // The height it opens with stays, or the search field could move while typing empties the grid.
    element.style.height = `${element.offsetHeight}px`;
    let width = innerWidth;
    const resize = () => {
      place();
      // Not for the keyboard on the screen, which changes only the height.
      if (innerWidth === width) return;
      width = innerWidth;
      element.style.height = '';
      element.style.height = `${element.offsetHeight}px`;
    };
    if (prefersSearchFocus()) search.current?.focus();
    grid.current
      ?.querySelector<HTMLButtonElement>('[aria-current="true"]')
      ?.scrollIntoView({ block: 'center', inline: 'nearest' });
    addEventListener('resize', resize);
    return () => {
      removeEventListener('resize', resize);
      close();
      trigger.current?.focus({ preventScroll: true });
    };
  }, [open, direction]);

  useKeptPlace(grid, { sheet: '.ayah-picker', parts: 'button', open });

  // Close if the study unloads (e.g. a collection change) while the picker is open.
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const choose = (number: number) => {
    if (!ayahs.includes(number)) return;
    setOpen(false);
    onSelect(number);
  };

  const focusNumber = (number: number | undefined) => {
    if (number === undefined) return;
    setFocusTarget(number);
    grid.current?.querySelector<HTMLButtonElement>(`[data-ayah="${number}"]`)?.focus();
  };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (exact !== undefined) choose(exact);
    } else if (event.key === 'ArrowDown' && shown.length) {
      event.preventDefault();
      focusNumber(rovingTarget);
    } else if (event.key === 'Escape' && digits) {
      // Escape clears the number first; a second Escape closes the dialog.
      event.preventDefault();
      setDigits('');
    }
  };

  const onGridKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-ayah]');
    if (!button || !grid.current) return;
    const index = shown.indexOf(Number(button.dataset.ayah));
    const columns = Math.max(
      1,
      getComputedStyle(grid.current).gridTemplateColumns.split(' ').filter(Boolean).length,
    );
    const step = direction === 'rtl' ? -1 : 1;
    const moves: Record<string, number> = {
      ArrowRight: index + step,
      ArrowLeft: index - step,
      ArrowDown: index + columns,
      ArrowUp: index - columns,
      Home: 0,
      End: shown.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = moves[event.key];
    if (event.key === 'ArrowUp' && next < 0) {
      search.current?.focus();
      return;
    }
    focusNumber(shown[Math.min(Math.max(next, 0), shown.length - 1)]);
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="ayah-selector selector-chip"
        aria-label={`${ui.selectAyah}${ui.comma}${ui.ayah} ${formatCount(current, language)}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-ayah={current}
        disabled={disabled}
        onClick={() => {
          setDigits('');
          setFocusTarget(current);
          setOpen(true);
        }}
      >
        <span className="selector-copy">
          <small>{ui.ayah}</small>
          <strong>{formatCount(current, language)}</strong>
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        className="ayah-picker ui"
        lang={language}
        dir={direction}
        aria-labelledby={`${id}-title`}
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (clickedBeside(event)) setOpen(false);
        }}
      >
        {open && (
          <div className="ayah-picker-shell">
            <PickerHeader
              titleId={`${id}-title`}
              title={ui.selectAyah}
              language={language}
              onClose={() => setOpen(false)}
            />
            <SearchField
              input={search}
              type="text"
              inputMode="numeric"
              enterKeyHint="go"
              language={language}
              label={ui.searchAyah}
              placeholder={ui.searchAyah}
              aria-controls={shown.length ? `${id}-grid` : undefined}
              value={formatCount(digits, language)}
              onChange={(value) => {
                setDigits(typedDigits(value));
                grid.current?.scrollTo({ top: 0 });
              }}
              onKeyDown={onSearchKey}
            />
            <p className={shown.length ? 'sr-only' : 'ayah-no-match'} role="status">
              {!shown.length
                ? ui.noAyahMatch
                : digits &&
                  `${formatCount(shown.length, language)} ${shown.length === 1 ? ui.match : ui.matches}`}
            </p>
            {shown.length > 0 && (
              <div
                ref={grid}
                id={`${id}-grid`}
                className="ayah-grid"
                role="group"
                aria-label={ui.selectAyah}
                onKeyDown={onGridKey}
              >
                {shown.map((number) => (
                  <button
                    type="button"
                    key={number}
                    data-ayah={number}
                    className={number === exact ? 'exact' : undefined}
                    aria-label={`${ui.ayah} ${formatCount(number, language)}`}
                    aria-current={number === current ? 'true' : undefined}
                    tabIndex={number === rovingTarget ? 0 : -1}
                    onFocus={() => setFocusTarget(number)}
                    onClick={() => choose(number)}
                  >
                    {formatCount(number, language)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
