import {
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
} from 'react';
import {
  defaultTextSizes,
  formatCount,
  getUiStrings,
  getSurahTitle,
  translationText,
  quranText,
  quranAyahEndGapExtra,
  quranWordEndRoom,
  quranWordGapExtra,
  type ReadingFont,
  type StudyData,
  type TextSizes,
  type UiLanguage,
  type UiStrings,
  type Word,
} from '@quran-grammar/core';
import { UrduFontContext, useUrduText } from '../urdu-text';
import { useAyahHeights } from '../use-ayah-heights';
import type { ReadingLayout } from '../use-reading-layout';

const arabicDigits = (value: number) =>
  String(value).replace(/[0-9]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]!);
/** Ayah-marker digits: IndoPak fonts use Urdu digits (Al Qalam has no Arabic-Indic digit glyphs). */
const ayahNumber = (value: number, font: ReadingFont) =>
  font.script === 'indopak' ? formatCount(value, 'ur') : arabicDigits(value);

/**
 * The space between two words of running Quranic text. IndoPak fonts widen it with word-spacing
 * (see quranWordGapExtra): runs of spaces would collapse in HTML.
 */
export function WordGap({ font }: { font: ReadingFont }) {
  const extra = quranWordGapExtra('', font);
  return extra === 0 ? ' ' : <span style={{ wordSpacing: `${extra}em` }}> </span>;
}

/**
 * Room for a closing pause sign, which IndoPak fonts draw past the end of its word (fonts.ts). It
 * belongs to the word: at the end of a line the sign would leave the column, and the ayahs of long
 * Surahs are cut off there.
 */
export function pauseSignRoom(text: string, font: ReadingFont): CSSProperties | undefined {
  const room = quranWordEndRoom(text, font);
  return room > 0 ? { paddingInlineEnd: `${room}em` } : undefined;
}

const noBreakSpace = String.fromCharCode(0xa0);

/** The gap between an ayah's last word and its marker (inside the no-wrap .ayah-tail). */
function AyahEndGap({ font }: { font: ReadingFont }) {
  const extra = quranAyahEndGapExtra('', font);
  return extra === 0 ? (
    noBreakSpace
  ) : (
    <span style={{ wordSpacing: `${extra}em` }}>{noBreakSpace}</span>
  );
}

type SelectHandler = (id: string, trigger: HTMLButtonElement) => void;

/** Chapters this long render off-screen ayahs lazily (CSS content-visibility). */
const windowedFromWords = 1000;
/** Feeds the placeholder height estimate for lazily rendered ayahs (see styles.css). */
const wordCount = (count: number) => ({ '--ayah-words': count }) as CSSProperties;
type Ayah = StudyData['ayahs'][number];

interface Props {
  study: StudyData;
  language: UiLanguage;
  selectedId: string | null;
  meanings: boolean;
  filtering: boolean;
  matches: Set<string>;
  layout: ReadingLayout;
  /** Selected Urdu translation (Settings). */
  translationId: string;
  /** The selected Quran font: IndoPak fonts show the IndoPak text (see quranText). */
  quranFont: ReadingFont;
  /** Quran and translation text sizes (Settings); they scale the placeholder estimates. */
  textSizes?: TextSizes;
  /** Height of the sticky study toolbar, which covers the top of the page. */
  stickyHeight: number;
  /** The word at which the Tab key enters the text; from there the arrow keys go on. */
  tabStop: string | undefined;
  onSelect: SelectHandler;
  /** Reports the ayah at the top of the text, below the toolbar, while the reader scrolls. */
  onScroll?: (ayah: number) => void;
  /** The column has become wider or narrower, so its lines break elsewhere. */
  onNewLines?: () => void;
}

interface AyahProps {
  ayah: Ayah;
  words: readonly Word[];
  /** The selected word id when it is in this ayah, otherwise null (keeps other ayahs memoized). */
  selectedId: string | null;
  strings: UiStrings;
  language: UiLanguage;
  quranFont: ReadingFont;
  onSelect: SelectHandler;
}

/**
 * Plain layouts keep words tappable as inline buttons (no card styling) plus an ayah marker. The
 * marker follows the last word after a no-break gap, so it never starts a line alone; IndoPak fonts
 * get wider word gaps (see WordGap) so pause marks do not overprint the next word.
 */
const PlainWords = memo(function PlainWords({
  ayah,
  words,
  selectedId,
  strings,
  language,
  quranFont,
  onSelect,
}: AyahProps) {
  const marker = (
    <span
      className="ayah-end"
      role="img"
      aria-label={`${strings.ayah} ${formatCount(ayah.number, language)}`}
    >
      {ayahNumber(ayah.number, quranFont)}
    </span>
  );
  return (
    <>
      {words.map((word, index) => {
        const text = quranText(word, quranFont);
        const button = (
          <button
            type="button"
            tabIndex={-1}
            data-word-id={word.id}
            className={`plain-word ${selectedId === word.id ? 'selected' : ''}`}
            aria-pressed={selectedId === word.id}
            aria-label={word.meaningUrdu ? `${text}، ${word.meaningUrdu}` : text}
            style={pauseSignRoom(text, quranFont)}
            onClick={(event) => onSelect(word.id, event.currentTarget)}
          >
            {text}
          </button>
        );
        if (index < words.length - 1) {
          return (
            <span key={word.id}>
              {button}
              <WordGap font={quranFont} />
            </span>
          );
        }
        // Browsers may break before an inline-block even after a no-break space: the last word,
        // the gap and the marker are kept together explicitly.
        return (
          <span key={word.id} className="ayah-tail">
            {button}
            <AyahEndGap font={quranFont} />
            {marker}
          </span>
        );
      })}
      {words.length === 0 && marker}
    </>
  );
});

/** The selected translation under an ayah (the translator is named only in Settings). */
function AyahTranslation({ text }: { text: string }) {
  return <p className="ayah-translation">{useUrduText()(text)}</p>;
}

const GrammarAyah = memo(function GrammarAyah({
  ayah,
  words,
  selectedId,
  strings,
  language,
  quranFont,
  onSelect,
  meanings,
  filtering,
  matches,
  translation,
}: AyahProps & {
  meanings: boolean;
  filtering: boolean;
  matches: Set<string>;
  translation: string;
}) {
  const urdu = useUrduText();
  return (
    <article
      className="ayah"
      id={`ayah-${ayah.number}`}
      data-ayah={ayah.number}
      style={wordCount(words.length)}
    >
      <h2
        className="ayah-heading ui"
        lang={language}
        dir={language === 'ur' ? 'rtl' : 'ltr'}
        aria-label={`${strings.ayah} ${formatCount(ayah.number, language)}`}
      >
        <span className="ayah-number">{formatCount(ayah.number, language)}</span>
        <span>{strings.ayah}</span>
      </h2>
      <div className="ayah-words">
        {words.map((word) => (
          <button
            type="button"
            tabIndex={-1}
            key={word.id}
            data-word-id={word.id}
            className={`quran-word ${word.pos} ${selectedId === word.id ? 'selected' : ''} ${filtering ? (matches.has(word.id) ? 'matched' : 'unmatched') : ''}`}
            aria-pressed={selectedId === word.id}
            onClick={(event) => onSelect(word.id, event.currentTarget)}
          >
            <span
              className="arabic"
              lang="ar"
              translate="no"
              style={pauseSignRoom(quranText(word, quranFont), quranFont)}
            >
              {quranText(word, quranFont)}
            </span>
            {meanings && word.meaningUrdu && (
              <span className="word-meaning">{urdu(word.meaningUrdu)}</span>
            )}
            <span className={`word-kind ${word.pos}`}>{urdu(word.posUrdu)}</span>
          </button>
        ))}
      </div>
      {translation && (
        <AyahTranslation text={translation} />
      )}
    </article>
  );
});

const PlainAyah = memo(function PlainAyah({
  translation,
  ...props
}: AyahProps & { translation: string }) {
  return (
    <article
      className="ayah plain-ayah"
      id={`ayah-${props.ayah.number}`}
      data-ayah={props.ayah.number}
      style={wordCount(props.words.length)}
    >
      <p className="ayah-text arabic" lang="ar" translate="no" dir="rtl">
        <PlainWords {...props} />
      </p>
      {translation && (
        <AyahTranslation text={translation} />
      )}
    </article>
  );
});

/**
 * The ayah at the top of the text, below a toolbar of this height: the last one that has begun at
 * the reading line or above. The line lies 44px down, less than a line of text: a jump puts an ayah
 * there, and all that is left above it of the one before is its margin or the end of its last line.
 */
export function ayahAtTop(toolbar: number): HTMLElement | undefined {
  const ayahs = document.querySelectorAll<HTMLElement>('#reading [id^="ayah-"]');
  const start = (index: number) => ayahs[index]?.getClientRects()[0];
  const line = toolbar + 44;
  let [found, last] = [0, ayahs.length - 1];
  while (found < last) {
    const middle = Math.ceil((found + last) / 2);
    const { top = Infinity } = start(middle) ?? {};
    if (top <= line) found = middle;
    else last = middle - 1;
  }
  // In continuous text several ayahs can begin in that line: the first of them.
  const { top = 0, bottom = 0 } = start(found) ?? {};
  while (bottom > line && found > 0 && (start(found - 1)?.top ?? 0) > top - 4) found -= 1;
  return ayahs[found];
}

export function Reading({
  study,
  language,
  selectedId,
  meanings,
  filtering,
  matches,
  layout,
  translationId,
  quranFont,
  textSizes = defaultTextSizes,
  stickyHeight,
  tabStop,
  onSelect,
  onScroll,
  onNewLines,
}: Props) {
  const strings = getUiStrings(language);
  const card = useRef<HTMLDivElement>(null);
  // Each ayah re-renders only when its own words change selection; the handler stays stable.
  const latestSelect = useRef(onSelect);
  latestSelect.current = onSelect;
  const select = useCallback<SelectHandler>((id, trigger) => latestSelect.current(id, trigger), []);
  const latestScroll = useRef(onScroll);
  latestScroll.current = onScroll;
  const latestNewLines = useRef(onNewLines);
  latestNewLines.current = onNewLines;
  const wordsByAyah = useMemo(() => {
    const groups = new Map<number, Word[]>();
    for (const word of study.words) {
      const group = groups.get(word.ayah);
      if (group) group.push(word);
      else groups.set(word.ayah, [word]);
    }
    return groups;
  }, [study]);
  const selectedAyah = study.words.find((word) => word.id === selectedId)?.ayah ?? null;
  const showTranslation = layout.translation;
  const windowed = study.words.length >= windowedFromWords && (layout.grammar || showTranslation);

  // Placeholder heights for lazily rendered ayahs: a base plus a share for each word, which
  // shrinks as the column widens. Word blocks grow about linearly with the size of the Quran text
  // (their meaning and word type keep theirs), running text with its square. A layout effect: the
  // first jump to an ayah needs them.
  useLayoutEffect(() => {
    const root = card.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const { quran, translation } = textSizes;
    const base = layout.grammar
      ? 170 + (showTranslation ? 30 + 15 * translation : 0)
      : 36 + 45 * quran + 12 * translation;
    const perWordArea = layout.grammar
      ? 23700 * (0.32 + 0.68 * quran) * (meanings ? 1 : 0.82) +
        (showTranslation ? 2400 * translation ** 2 : 0)
      : 5220 * quran ** 2 + 2280 * translation ** 2;
    const ayahPadding = layout.grammar ? 34 : 8;
    let width = root.clientWidth;
    const update = () => {
      if (!windowed) return;
      root.style.setProperty('--ayah-base', `${base}px`);
      root.style.setProperty(
        '--word-block',
        `${(perWordArea / Math.max(width - ayahPadding, 240)).toFixed(1)}px`,
      );
    };
    update();
    // Every word of the text inherits the estimate, so a new one takes Safari a third of a second in
    // Al-Baqarah. While the divider or the window is being pulled it waits for the end.
    let pulled = 0;
    const observer = new ResizeObserver(() => {
      if (root.clientWidth === width) return;
      width = root.clientWidth;
      if (!pulled && !document.querySelector('.split-handle[data-dragging]')) update();
      window.clearTimeout(pulled);
      pulled = window.setTimeout(() => {
        pulled = 0;
        update();
        latestNewLines.current?.();
      }, 400);
      latestNewLines.current?.();
    });
    observer.observe(root);
    return () => {
      window.clearTimeout(pulled);
      observer.disconnect();
    };
  }, [windowed, layout.grammar, showTranslation, textSizes, meanings]);
  const urduFont = use(UrduFontContext);
  useAyahHeights(
    card,
    windowed,
    [
      study.surah.number,
      language,
      layout.grammar,
      showTranslation && translationId,
      meanings,
      quranFont.id,
      urduFont.id,
      textSizes.quran,
      textSizes.translation,
    ].join(),
  );

  // The text is one stop for the Tab key; Al-Baqarah has 6,116 words. Written to the element
  // itself: while the reader scrolls, this must not draw the ayahs again.
  useEffect(() => {
    const word = card.current?.querySelector<HTMLElement>(`[data-word-id="${tabStop}"]`);
    if (!word) return;
    word.tabIndex = 0;
    return () => void (word.tabIndex = -1);
  }, [tabStop, study, layout.grammar, showTranslation]);

  // The sticky ayah selector follows the reader's place.
  useEffect(() => {
    const report = () => {
      const ayah = ayahAtTop(stickyHeight);
      if (ayah) latestScroll.current?.(Number(ayah.id.slice(5)));
    };
    report();
    window.addEventListener('scroll', report, { passive: true });
    return () => window.removeEventListener('scroll', report);
  }, [study, layout.grammar, showTranslation, stickyHeight]);

  const common = (ayah: Ayah) => ({
    ayah,
    words: wordsByAyah.get(ayah.number) ?? [],
    selectedId: selectedAyah === ayah.number ? selectedId : null,
    strings,
    language,
    quranFont,
    onSelect: select,
  });
  return (
    <div
      ref={card}
      className={`reading-card ${layout.grammar ? '' : 'plain-reading'} ${windowed ? 'windowed' : ''}`}
      id="reading"
      role="region"
      tabIndex={-1}
      aria-label={`${getSurahTitle(study.surah.number, language)}${strings.separator}${strings.words}`}
      dir="rtl"
      lang="ur"
    >
      {!layout.grammar && !showTranslation ? (
        // Mushaf-like: one continuous, justified Quranic text in which each ayah follows the
        // previous ayah's marker on the same line; each ayah is an inline span for ayah jumps.
        <p className="ayah-text mushaf-text arabic" lang="ar" translate="no" dir="rtl">
          {study.ayahs.map((ayah) => (
            <span className="plain-ayah" id={`ayah-${ayah.number}`} key={ayah.number}>
              <PlainWords {...common(ayah)} />
              <WordGap font={quranFont} />
            </span>
          ))}
        </p>
      ) : !layout.grammar ? (
        study.ayahs.map((ayah) => (
          <PlainAyah
            key={ayah.number}
            {...common(ayah)}
            translation={translationText(ayah.translations, translationId)}
          />
        ))
      ) : (
        study.ayahs.map((ayah) => (
          <GrammarAyah
            key={ayah.number}
            {...common(ayah)}
            meanings={meanings}
            filtering={filtering}
            matches={matches}
            translation={showTranslation ? translationText(ayah.translations, translationId) : ''}
          />
        ))
      )}
    </div>
  );
}
