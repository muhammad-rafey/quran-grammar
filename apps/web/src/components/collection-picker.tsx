import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import {
  formatCount,
  getJuzForAyah,
  getJuzStartAyah,
  getUiStrings,
  getSurahTitle,
  juzCatalog,
  searchSurahs,
  surahCatalog,
  type SurahCatalogEntry,
  type UiLanguage,
} from '@quran-grammar/core';
import { calmScroll } from '../hold-in-place';
import { clickedBeside, openModal, scrollerOf } from './modal';
import { PickerHeader, prefersSearchFocus } from './picker-dialog';
import { SearchField } from './search-field';

export type CollectionMode = 'surah' | 'juz';

function SurahRow({
  surah,
  language,
  current,
  suggested,
  detail,
  jumpAyah,
  onChoose,
}: {
  surah: SurahCatalogEntry;
  language: UiLanguage;
  current: boolean;
  /** The row Enter in the search field opens. */
  suggested: boolean;
  /** Replaces the ayah count: the ayah range inside a juz. */
  detail?: string;
  jumpAyah?: number;
  onChoose: () => void;
}) {
  const ui = getUiStrings(language);
  const urdu = language === 'ur';
  // A no-break space: a long subtitle wraps before the count, not inside it.
  const count = `${formatCount(surah.ayahCount, language)}\u00a0${ui.ayahs}`;
  return (
    <button
      type="button"
      className={`catalog-entry${suggested ? ' is-suggested' : ''}`}
      data-surah={surah.number}
      aria-current={current ? 'true' : undefined}
      onClick={onChoose}
    >
      <span className="catalog-number">{formatCount(surah.number, language)}</span>
      <span className="catalog-entry-copy">
        {urdu ? (
          <>
            <strong lang="ar" translate="no" dir="rtl">
              {surah.nameArabic}
            </strong>
            <small>
              <bdi lang="en" dir="ltr">
                {surah.nameEnglish}
              </bdi>
              <span>{ui.separator}</span>
              <span className="ayah-range">{detail ?? count}</span>
            </small>
          </>
        ) : (
          <>
            <strong lang="en">{surah.nameEnglish}</strong>
            <small>
              <span>{`${surah.meaningEnglish}${ui.separator}`}</span>
              <span className="ayah-range">{detail ?? count}</span>
            </small>
          </>
        )}
      </span>
      {!urdu && (
        <span className="catalog-arabic" lang="ar" translate="no" dir="rtl">
          {surah.nameArabic}
        </span>
      )}
      {jumpAyah !== undefined && (
        <span className="catalog-jump">{`${ui.ayah} ${formatCount(jumpAyah, language)}`}</span>
      )}
      {current && <Check size={18} aria-hidden="true" />}
    </button>
  );
}

export function CollectionPicker({
  language,
  mode,
  surahNumber,
  ayahNumber,
  onSelect,
}: {
  language: UiLanguage;
  mode: CollectionMode;
  surahNumber: number;
  ayahNumber: number;
  /** startAyah is the chapter's first ayah inside the chosen juz, a searched ayah, or 1. */
  onSelect: (mode: CollectionMode, surahNumber: number, startAyah: number) => void;
}) {
  const ui = getUiStrings(language);
  const direction = language === 'ur' ? 'rtl' : 'ltr';
  const id = useId();
  const [open, setOpen] = useState(false);
  const [browseMode, setBrowseMode] = useState<CollectionMode>(mode);
  // The juz whose chapters are listed below it.
  const [openJuz, setOpenJuz] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const currentJuz =
    getJuzForAyah(surahNumber, ayahNumber) ??
    juzCatalog.find((juz) => juz.surahNumbers.includes(surahNumber));
  const chosen =
    mode === 'surah' ? ui.surah : `${ui.juz} ${formatCount(currentJuz?.number || 1, language)}`;
  const results = useMemo(() => searchSurahs(query), [query]);
  const searching = query.trim() !== '';
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const browse = (value: CollectionMode) => {
    setBrowseMode(value);
    setOpenJuz(currentJuz?.number ?? null);
    setQuery('');
  };
  useLayoutEffect(() => {
    if (!open || !dialog.current) return;
    const close = openModal(dialog.current);
    return () => {
      close();
      trigger.current?.focus({ preventScroll: true });
    };
  }, [open]);
  // A list opens at the current chapter or juz, with one row above it.
  useEffect(() => {
    if (!open) return;
    const row = list.current?.querySelector('[aria-expanded="true"], [aria-current="true"]');
    (row?.previousElementSibling ?? row)?.scrollIntoView({ block: 'start', inline: 'nearest' });
    if (browseMode === 'surah' && prefersSearchFocus()) search.current?.focus();
  }, [open, browseMode]);
  const select = (number: number, startAyah = 1) => {
    onSelect(browseMode, number, startAyah);
    setOpen(false);
  };
  const changeQuery = (value: string) => {
    setQuery(value);
    list.current?.scrollTo({ top: 0 });
  };
  /** The chosen row stays where it is, also when a longer group above it closes. */
  const toggleJuz = (number: number, row: HTMLElement) => {
    const element = scrollerOf(list.current!, 'dialog');
    const { top } = row.getBoundingClientRect();
    const opens = openJuz !== number;
    flushSync(() => setOpenJuz(opens ? number : null));
    element.scrollTop += row.getBoundingClientRect().top - top;
    if (!opens) return;
    // It only moves up as far as its first chapters need to be seen.
    const area = element.getBoundingClientRect();
    const place = row.getBoundingClientRect();
    const seen = Math.min(row.nextElementSibling!.clientHeight, 3 * place.height);
    const hidden = Math.min(place.bottom + seen - area.bottom, place.top - area.top);
    if (hidden > 0) element.scrollBy({ top: hidden, behavior: calmScroll() });
  };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const first = searching ? results[0] : undefined;
      if (first) select(first.surah.number, first.ayah ?? 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      // The list opens at the current chapter; the best match of a search is the first row.
      list.current
        ?.querySelector<HTMLButtonElement>(searching ? 'button' : '[aria-current="true"]')
        ?.focus();
    } else if (event.key === 'Escape' && query) {
      // Escape clears the search first; a second Escape closes the dialog.
      event.preventDefault();
      changeQuery('');
    }
  };
  // Arrow keys move through the rows; up from the first row returns to the search field.
  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: buttons.length - 1,
    };
    if (event.key in moves) {
      event.preventDefault();
      const next = moves[event.key]!;
      if (next < 0) search.current?.focus();
      else buttons[Math.min(next, buttons.length - 1)]?.focus();
    } else if (
      search.current &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key !== ' '
    ) {
      // Typing on a row continues the search.
      search.current.focus();
    }
  };

  const juzSummary = (surahNumbers: readonly number[]) => {
    const names = surahNumbers.map((number) => getSurahTitle(number, language));
    return names.length > 2 ? `${names[0]} – ${names.at(-1)}` : names.join(ui.separator);
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="collection-trigger selector-chip"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${mode === 'surah' ? ui.selectSurah : ui.selectJuz}${ui.comma}${chosen} ${getSurahTitle(surahNumber, language)}`}
        onClick={() => {
          browse(mode);
          setOpen(true);
        }}
      >
        <span className="selector-copy">
          <small>{chosen}</small>
          <strong>{getSurahTitle(surahNumber, language)}</strong>
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        className="catalog-dialog ui"
        lang={language}
        dir={direction}
        aria-labelledby="catalog-title"
        onCancel={(event) => {
          if (browseMode === 'surah' && query) {
            event.preventDefault();
            changeQuery('');
            search.current?.focus();
          } else setOpen(false);
        }}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (clickedBeside(event)) setOpen(false);
        }}
      >
        <div className="catalog-shell">
          <PickerHeader
            titleId="catalog-title"
            title={browseMode === 'surah' ? ui.selectSurah : ui.selectJuz}
            language={language}
            onClose={() => setOpen(false)}
          />
          <div className="catalog-modes" role="group" aria-label={`${ui.surah} / ${ui.juz}`}>
            {(['surah', 'juz'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={browseMode === value}
                onClick={() => browse(value)}
              >
                {value === 'surah' ? ui.surah : ui.juz}
              </button>
            ))}
          </div>
          {browseMode === 'surah' && (
            <>
              <SearchField
                input={search}
                enterKeyHint="go"
                language={language}
                label={ui.searchSurahLabel}
                placeholder={ui.searchSurah}
                aria-controls={`${id}-list`}
                aria-describedby={`${id}-status`}
                value={query}
                onChange={changeQuery}
                onKeyDown={onSearchKey}
              />
              <p id={`${id}-status`} className="sr-only" role="status">
                {searching
                  ? `${formatCount(results.length, language)} ${results.length === 1 ? ui.match : ui.matches}`
                  : ''}
              </p>
            </>
          )}
          <div
            ref={list}
            id={`${id}-list`}
            className="catalog-list"
            key={browseMode}
            onKeyDown={onListKey}
          >
            {browseMode === 'surah' ? (
              results.length ? (
                results.map((result, index) => (
                  <SurahRow
                    key={result.surah.number}
                    surah={result.surah}
                    language={language}
                    current={result.surah.number === surahNumber}
                    suggested={searching && index === 0}
                    jumpAyah={result.ayah}
                    onChoose={() => select(result.surah.number, result.ayah ?? 1)}
                  />
                ))
              ) : (
                <div className="catalog-empty">
                  <p>{ui.noSurahMatch}</p>
                  <small>{ui.surahSearchHelp}</small>
                </div>
              )
            ) : (
              juzCatalog.map((juz) => (
                <Fragment key={juz.number}>
                  <button
                    type="button"
                    className="catalog-entry"
                    data-juz={juz.number}
                    aria-expanded={juz.number === openJuz}
                    onClick={(event) => toggleJuz(juz.number, event.currentTarget)}
                  >
                    <span className="catalog-number">{formatCount(juz.number, language)}</span>
                    <span className="catalog-entry-copy">
                      <strong>{`${ui.juz} ${formatCount(juz.number, language)}`}</strong>
                      <small>{juzSummary(juz.surahNumbers)}</small>
                    </span>
                    <ChevronDown size={18} aria-hidden="true" />
                  </button>
                  {juz.number === openJuz && (
                    <div
                      className="juz-surahs"
                      role="group"
                      aria-label={`${ui.juz} ${formatCount(juz.number, language)}`}
                    >
                      {juz.ranges.map((range) => (
                        <SurahRow
                          key={range.surah}
                          surah={surahCatalog[range.surah - 1]!}
                          language={language}
                          current={range.surah === surahNumber}
                          suggested={false}
                          detail={`${ui.ayahRange} ${formatCount(range.firstAyah, language)}–${formatCount(range.lastAyah, language)}`}
                          onChoose={() =>
                            select(range.surah, getJuzStartAyah(juz.number, range.surah))
                          }
                        />
                      ))}
                    </div>
                  )}
                </Fragment>
              ))
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
