import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, GraduationCap, ListFilter, SlidersHorizontal } from 'lucide-react';
import {
  matchesWord,
  availableSurahNumbers,
  getSurahTitle,
  formatCount,
  getUiStrings,
  type PartOfSpeechFilter,
} from '@quran-grammar/core';
import { AyahPicker } from './components/ayah-picker';
import { CollectionPicker, type CollectionMode } from './components/collection-picker';
import { LoadState, PracticeGrammar } from './components/practice';
import { ayahAtTop, Reading } from './components/reading';
import { SettingsView } from './components/settings-view';
import { SplitPane } from './components/split-pane';
import { useTopicReviews } from './components/topic-review';
import { TopicDialog } from './components/topic-dialog';
import { WordDetail } from './components/word-detail';
import { WordSheet } from './components/word-sheet';
import { holdInPlace, layOutAround } from './hold-in-place';
import { leftAt } from './left-at';
import { ignoreSecondTap, readerActions, usesKeys } from './reader-input';
import { UrduFontContext } from './urdu-text';
import { useMobileLayout, useStudy } from './use-study';
import { useInterfaceLanguage } from './use-interface-language';
import { LanguageButton } from './components/language-button';
import { usePageTitle } from './use-page-title';
import { useReadingLayout } from './use-reading-layout';
import { placeAddress, savedPlace, useReadingPlace } from './use-reading-place';
import { useScrollPlaces } from './use-scroll-places';
import { useTranslationChoice } from './use-translation';
import { useFonts } from './use-fonts';
import { useTextSize } from './use-text-size';
import { useTheme } from './use-theme';
import type { PracticeFilter } from './use-api';
import {
  practiceFilter,
  practiceKey,
  readEntry,
  recordScreen,
  recordTopicPlace,
  replaceHash,
  returnTo,
  sameScreen,
  stepBack,
  type HistoryEntry,
  type HistoryScreen,
  type NewEntry,
  type StudyView,
  type TopicPlace,
  type WordPlace,
} from './practice-history';

/** `surah=2&ayah=255` or `word=2:255:7`, or null when it names no Surah. */
function readPlace(address: string) {
  const params = new URLSearchParams(address);
  const word = params.get('word')?.split(':');
  const surah = Number(word?.[0] || params.get('surah'));
  if (!availableSurahNumbers.includes(surah)) return null;
  const ayah = Number(word?.[1] ?? params.get('ayah'));
  return {
    surah,
    word: word?.[2] ? word.join(':') : null,
    // Juz selections open a chapter at its first ayah inside that juz, e.g. Al-Kahf 75 for Juz 16.
    // With a word it is for an address that names one word too many.
    ayah: Number.isSafeInteger(ayah) && ayah > 1 ? ayah : null,
  };
}

/** The place that the address names; without one, the place where the reader stopped. */
const readLocation = (hash = location.hash) =>
  readPlace(hash.slice(1)) ?? readPlace(savedPlace()) ?? { surah: 1, word: null, ayah: null };

const wordAddress = (id: string) => `#word=${encodeURIComponent(id)}`;

function scrollIntoPlace(selector: string, block: 'start' | 'center', ended?: () => void) {
  // What use-ayah-heights.ts has taken up above the text: the first ayahs would be out of reach.
  document.getElementById('reading')?.style.removeProperty('margin-top');
  const target = document.querySelector(selector);
  const laidOut = target && layOutAround(target);
  holdInPlace(
    () => target?.scrollIntoView({ behavior: 'instant', block }),
    () => {
      laidOut?.();
      ended?.();
    },
  );
}

export function App() {
  /** After a reload: what was on screen. */
  const [start] = useState(() => {
    const entry = readEntry(history.state);
    const word = leftAt<WordPlace>('word') ?? entry?.word;
    return entry && { ...entry, word, place: leftAt<TopicPlace>('topic') ?? entry.place };
  });
  // The place in Study to go to. It waits for the Surah, and until Study is on screen.
  const [locationRequest, setLocationRequest] = useState<{
    readonly surah: number;
    readonly word: string | null;
    readonly ayah: number | null;
    /** The word to show beside the text, if the address names none. */
    readonly beside?: string | undefined;
  }>(() => ({ ...readLocation(), beside: start?.word?.id }));
  const firstRequest = useRef(locationRequest);
  const [appliedRequest, setAppliedRequest] = useState<typeof locationRequest | null>(null);
  const arrived = appliedRequest === locationRequest;
  const { data: study, error, retry } = useStudy(locationRequest.surah);
  const mobile = useMobileLayout();
  const interfaceLanguage = useInterfaceLanguage();
  const { language } = interfaceLanguage;
  const theme = useTheme();
  const readingLayout = useReadingLayout();
  const { layout } = readingLayout;
  const fonts = useFonts();
  const { quranFont } = fonts;
  const textSize = useTextSize();
  const translation = useTranslationChoice();
  const { translationId } = translation;
  const ui = getUiStrings(language);
  const direction = language === 'ur' ? 'rtl' : 'ltr';
  const filters: { id: PartOfSpeechFilter; label: string }[] = [
    { id: 'all', label: ui.allWords },
    { id: 'noun', label: ui.noun },
    { id: 'verb', label: ui.verb },
    { id: 'particle', label: ui.particle },
    { id: 'pronoun', label: ui.pronoun },
  ];
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('1:1:1');
  /** The reader has opened the selected word; otherwise it is only the first one of its ayah. */
  const [wordChosen, setWordChosen] = useState(false);
  const [view, setView] = useState<StudyView>(start?.view ?? 'words');
  const [practice, setPractice] = useState<PracticeFilter | null>(() =>
    practiceFilter(start?.practice ?? null),
  );
  const [topic, setTopic] = useState<{
    id: string;
    trigger: HTMLElement | null;
    /** Back from an example or the quiz: the topic opens there. */
    place?: TopicPlace | null;
  } | null>(start?.topic ? { id: start.topic, trigger: null, place: start.place } : null);
  /** Study shows the word of an example or a question, above its topic or quiz. */
  const [visit, setVisit] = useState(start?.visit ?? false);
  const [collectionMode, setCollectionMode] = useState<CollectionMode>('surah');
  const [activeAyah, setActiveAyah] = useState(1);
  /** While the Surah is loading. */
  const ayahToCome = locationRequest.ayah ?? Number(locationRequest.word?.split(':')[1] ?? 1);
  const [pos, setPos] = useState<PartOfSpeechFilter>('all');
  const [meanings, setMeanings] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(
    () => mobile && locationRequest.word !== null && (start?.sheet ?? true),
  );
  const trigger = useRef<HTMLElement | null>(null);
  const header = useRef<HTMLElement>(null);
  /** The site header has scrolled away: the word panel then has its room. */
  const [headerGone, setHeaderGone] = useState(false);
  const stickyArea = useRef<HTMLDivElement>(null);
  const [stickyHeight, setStickyHeight] = useState(0);
  const selected = study?.words.find((word) => word.id === selectedId) || study?.words[0];
  // Read when the visible ayahs are reported. A link sets it at once: its scroll, and so the
  // report, can come before React has rendered the new selection (Safari).
  const selectedAyah = useRef<number | undefined>(undefined);
  selectedAyah.current = selected?.ayah;
  const matches = useMemo(
    () =>
      new Set(
        study?.words.filter((word) => matchesWord(word, study, '', pos)).map((word) => word.id),
      ),
    [study, pos],
  );
  // Word-type filters only apply to the word-by-word grammar layout.
  const filtering = layout.grammar && pos !== 'all';
  const filtersActive = pos !== 'all' || !meanings;
  const filterLabel = filters.find((filter) => filter.id === pos)!.label;
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const resetFilters = () => {
    setPos('all');
    setMeanings(true);
    // The pressed button is gone now.
    filterTrigger.current?.focus({ preventScroll: true });
  };
  const matchCount =
    matches.size === 0
      ? ui.noResults
      : `${formatCount(matches.size, language)} ${matches.size === 1 ? ui.match : ui.matches}`;

  // A screen stays in the page once it has been opened: it comes back at once and as it was.
  const [opened, setOpened] = useState<readonly StudyView[]>([view]);
  if (!opened.includes(view)) setOpened([...opened, view]);
  const shown = (screen: StudyView) => (view === screen ? 'visible' : 'hidden');
  const { forgetPlace, keepPlace, reopen } = useScrollPlaces(
    view === 'practice' && practice ? 'quiz' : view,
    {
      anchor: () => {
        if (view === 'words') {
          const start = stickyArea.current?.offsetHeight ?? 0;
          const ayah = ayahAtTop(start);
          if (!ayah || ayah.getBoundingClientRect().top >= start) return ayah ?? null;
          // An ayah can be many screens long: the first of its words that is still in view.
          const words = [...ayah.querySelectorAll<HTMLElement>('[data-word-id]')];
          return words.find((word) => word.getBoundingClientRect().bottom > start) ?? ayah;
        }
        // Beside the middle, where the topics can have a gap between two columns. The second point
        // is for the gap between two rows.
        const [card, next] = [80, 100].map((y) =>
          document
            .elementFromPoint(innerWidth / 2 - 40, y)
            ?.closest<HTMLElement>('.topic-item, .settings-card'),
        );
        return card ?? next ?? null;
      },
      textTop: () => (view === 'words' ? (stickyArea.current?.offsetHeight ?? 0) : 0),
      movesItself: view === 'words' && !arrived,
      // The options above it can have got higher with the font that it has chosen.
      inView: () => (usesKeys() ? document.querySelector('.settings-card :focus') : null),
      placeAgain: () => view === 'words' && bringAgain(),
    },
  );
  // The blocks get higher or lower. (Chrome holds the text in place by itself, Safari does not.)
  useLayoutEffect(keepPlace, [meanings, quranFont, fonts.urduFont, keepPlace]);
  // These change only in Settings: with the text on screen, in those of another tab.
  useLayoutEffect(() => {
    if (view === 'words') keepPlace();
  }, [textSize.textSizes, layout, translationId]);
  const reading = view === 'words' && topic === null;
  // The ayah of an example is not where the reader stopped, unless they go on from there.
  const atExample =
    visit &&
    locationRequest.word !== null &&
    (!arrived || activeAyah === (locationRequest.ayah ?? 1));
  useReadingPlace(locationRequest.surah, activeAyah, {
    loaded: !!study,
    reading,
    atExample,
    wordOpen: !mobile || sheetOpen,
  });

  // Browser history (practice-history.ts): what opens above a screen pushes an entry, the browser's
  // Back restores the screen below, and the Back and Close buttons in the page are that same Back.
  const newEntry = useRef<NewEntry | null>(null);
  const recorded = useRef<HistoryEntry | null>(null);
  const topicTriggers = useRef(new Map<string, HTMLElement>());
  /** The page of the word from which the topic was opened, on the way back to it. */
  const wordPlace = useRef(start?.word ?? null);
  const currentPractice = practiceKey(practice);
  const currentTopic = topic?.id ?? null;
  const sheet = sheetOpen && view === 'words';
  useEffect(() => {
    const push = newEntry.current;
    newEntry.current = null;
    recorded.current = recordScreen(
      { view, practice: currentPractice, topic: currentTopic, sheet, visit },
      push,
    );
    ignoreSecondTap();
  }, [view, currentPractice, currentTopic, sheet, visit]);
  /** Back, Forward, or an address changed by hand, which has no record yet. */
  const restore = useRef<(entry: HistoryEntry | null) => void>(() => {});
  restore.current = (entry) => {
    const left = recorded.current;
    // Back to a word that had the screen for itself, but is beside the text now. The entry below
    // shows the same: Back would seem to do nothing there.
    if (
      entry?.sheet &&
      !mobile &&
      left?.below &&
      sameScreen(left.below, entry) &&
      entry.below &&
      sameScreen(entry.below, { ...entry, sheet: false })
    )
      return history.back();
    const place = readLocation();
    const screen: HistoryScreen = {
      view: entry?.view ?? 'words',
      practice: entry?.practice ?? null,
      topic: entry?.topic ?? null,
      // Not beside the text, where a tablet can have been turned since.
      sheet: mobile && place.word !== null && (entry?.sheet ?? true),
      visit: entry?.visit ?? false,
    };
    recorded.current = recordScreen(screen, null);
    newEntry.current = null;
    if (entry?.word) wordPlace.current = entry.word;
    // It begins again.
    if (screen.practice !== currentPractice) forgetPlace('quiz');
    setView(screen.view);
    setPractice(practiceFilter(screen.practice));
    setTopic(
      screen.topic
        ? {
            id: screen.topic,
            trigger: topicTriggers.current.get(screen.topic) ?? null,
            place: entry?.place ?? null,
          }
        : null,
    );
    setVisit(screen.visit);
    setSheetOpen(screen.sheet);
    if (entry) {
      // Only the word was closed: the reader goes on from there, although the address is older.
      if (left?.sheet && !entry.sheet && left.below && sameScreen(left.below, entry)) {
        if (entry.view === 'words' && !entry.topic) return;
      }
      const here = arrived
        ? { surah: locationRequest.surah, word: selected?.id, ayah: activeAyah }
        : locationRequest;
      const sameAyah = place.surah === here.surah && (place.ayah ?? 1) === (here.ayah ?? 1);
      if (sameAyah && (!place.word || place.word === here.word)) return;
    }
    setPos('all');
    setLocationRequest({ ...place, beside: entry?.word?.id });
  };
  useEffect(() => {
    const listener = (event: PopStateEvent) => restore.current(readEntry(event.state));
    window.addEventListener('popstate', listener);
    return () => window.removeEventListener('popstate', listener);
  }, []);
  const openTopic = (id: string, button: HTMLElement | null, word?: WordPlace) => {
    if (button) topicTriggers.current.set(id, button);
    if (topic?.id === id) return;
    newEntry.current = word ? { word } : {};
    setTopic({ id, trigger: button });
  };
  const reviews = useTopicReviews(view === 'practice' || topic !== null);
  const closeTopic = () => stepBack(() => setTopic(null));
  const selectPractice = (filter: PracticeFilter | null) => {
    if (!filter) return stepBack(() => setPractice(null));
    newEntry.current = {};
    forgetPlace('quiz');
    setPractice(filter);
  };

  /** The ayah the reader was brought to. It is the current one until they scroll on. */
  const broughtTo = useRef<{
    readonly ayah: number;
    readonly word: string | undefined;
    readonly actions: number;
    y?: number;
  } | null>(null);
  const placeOf = (ayah: number, word?: string) =>
    word ? `#reading [data-word-id="${word}"]` : `#ayah-${ayah}`;
  const bringTo = (ayah: number, word?: string) => {
    const place: typeof broughtTo.current = { ayah, word, actions: readerActions() };
    broughtTo.current = place;
    scrollIntoPlace(placeOf(ayah, word), word ? 'center' : 'start', () => {
      place.y = window.scrollY;
    });
  };
  const bringAgain = () => {
    const { ayah, word, actions } = broughtTo.current ?? {};
    if (!ayah || actions !== readerActions()) return false;
    bringTo(ayah, word);
    return true;
  };
  // It waits behind another screen, where nothing scrolls, and behind a topic that lies above the
  // sheet: that must open after it. Beside a topic in a window the text can be seen.
  const ready = view === 'words' && !(topic && mobile);
  // A layout effect: a Surah appears at the place, not at its beginning first.
  useLayoutEffect(() => {
    if (!study || !ready || arrived) return;
    setAppliedRequest(locationRequest);
    const find = (id?: string | null) => study.words.find((word) => word.id === id);
    const target = find(locationRequest.word);
    const place = target ?? study.words.find((word) => word.ayah === locationRequest.ayah);
    const chosen = target ?? find(locationRequest.beside);
    const word = chosen ?? place ?? study.words[0];
    setSelectedId(word.id);
    selectedAyah.current = word.ayah;
    setActiveAyah(place?.ayah ?? 1);
    setWordChosen(!!chosen);
    // The address can name a word that does not exist.
    if (!target) setSheetOpen(false);
    broughtTo.current = null;
    if (locationRequest === firstRequest.current && reopen()) return;
    // The place in the Surah before.
    forgetPlace('words');
    if (place) bringTo(place.ayah, target?.id);
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [study, locationRequest, ready, arrived]);

  const inQuiz = view === 'practice' && practice !== null;
  const pageTitle =
    view === 'practice'
      ? ui.practiceGrammar
      : view === 'settings'
        ? ui.settings
        : getSurahTitle(locationRequest.surah, language);
  usePageTitle(pageTitle, language, 'page');

  useEffect(() => {
    // The panel shows the word now.
    if (mobile || !sheetOpen) return;
    returnTo({ view, practice: currentPractice, topic: null, sheet: false, visit }, () =>
      setSheetOpen(false),
    );
  }, [mobile]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setHeaderGone(!entry!.isIntersecting));
    observer.observe(header.current!);
    return () => observer.disconnect();
  }, []);

  // The sticky study toolbar (with any open filters) offsets the word panel and ayah jumps.
  useLayoutEffect(() => {
    const element = stickyArea.current;
    const root = document.documentElement;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const height = Math.round(element.offsetHeight);
      root.style.setProperty('--sticky-height', `${height}px`);
      setStickyHeight(height);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--sticky-height');
    };
  }, [view]);

  // A quiz opened from a topic of the word hides the sheet; Back shows it again below the topic.
  const sheetShown = mobile && sheet && arrived;
  /** Back to the text, or to the topic or quiz that has shown the word. */
  const closeWord = () => stepBack(() => setSheetOpen(false));

  // The Tab key goes on from where the reader was brought: from the top of the page it would lead
  // them away. (The sheet above has taken the focus itself.)
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (!arrived || !(locationRequest.ayah || locationRequest.word)) return;
    if (focused !== document.body && focused?.getClientRects().length) return;
    const start = document.getElementById(visit && !mobile ? 'detail-title' : `ayah-${activeAyah}`);
    if (!start) return;
    start.tabIndex = -1;
    start.focus({ preventScroll: true });
  }, [arrived]);

  /** Bring a word into view in the reading column when it was chosen from elsewhere. */
  const revealWord = (id: string, focus = false) => {
    const selector = `#reading [data-word-id="${id}"]`;
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return;
    // At once: the next arrow key starts from the word with the focus.
    if (focus) element.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const box = element.getBoundingClientRect();
      const top = stickyArea.current?.getBoundingClientRect().bottom ?? 0;
      const bottom =
        document.querySelector('.bottom-nav')?.getBoundingClientRect().top ?? innerHeight;
      if (box.top >= top && box.bottom <= bottom) return;
      scrollIntoPlace(selector, 'center');
    });
  };
  // The closed word sheet leaves the reader at the word it showed last: the tapped one, or one
  // reached inside it (next, related words).
  const returnToWord = useRef(() => {});
  returnToWord.current = () => {
    const button = trigger.current;
    if (button?.isConnected && button.dataset.wordId === selected?.id)
      button.focus({ preventScroll: true });
    else if (selected) revealWord(selected.id, true);
  };
  const selectWord = (id: string, button?: HTMLElement) => {
    if (!study?.words.some((word) => word.id === id)) return;
    if (button) trigger.current = button;
    setSelectedId(id);
    setWordChosen(true);
    setActiveAyah(study.words.find((word) => word.id === id)!.ayah);
    if (mobile && !sheetOpen) {
      newEntry.current = { hash: wordAddress(id) };
      setSheetOpen(true);
      return;
    }
    replaceHash(wordAddress(id));
    // Next/previous and related words in the side panel keep the reading column in step.
    if (!mobile && !button) revealWord(id);
  };
  /** The current ayah is that of the opened word while it is in view, else the one at the top. */
  const scrolledTo = (top: number) => {
    const place = broughtTo.current;
    if (place) {
      // On the way there an iPhone can report another place for a moment.
      if (place.y === undefined) return;
      const moved = Math.abs(window.scrollY - place.y) > 8;
      const y = document.querySelector(placeOf(place.ayah, place.word))?.getBoundingClientRect().y;
      // The browser itself can move the page a little, and a scroll bar is not among the actions.
      const gone = y === undefined || y < 0 || y > window.innerHeight;
      if (gone || (moved && place.actions !== readerActions())) broughtTo.current = null;
    }
    // The reader is at the word in the sheet, wherever the text behind it is.
    if (sheetShown) return;
    const current = wordChosen ? selectedAyah.current : broughtTo.current?.ayah;
    const box = document.getElementById(`ayah-${current}`)?.getBoundingClientRect();
    const inView = box && box.bottom > stickyHeight && box.top < window.innerHeight - 80;
    setActiveAyah(current && inView ? current : top);
  };
  /** Where the Tab key enters the text: at the selected word, or at the ayah in view. */
  const tabStop = useMemo(
    () =>
      selected?.ayah === activeAyah
        ? selected.id
        : study?.words.find((word) => word.ayah === activeAyah)?.id,
    [study, selected, activeAyah],
  );
  const latestStep = useRef<(event: KeyboardEvent) => void>(() => {});
  // Arrow keys step through words in Quranic reading order (right to left): ← next, → previous.
  latestStep.current = (event) => {
    if (view !== 'words' || !study || !selected) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const target = event.target instanceof Element ? event.target : null;
    if (
      target?.closest(
        'input, textarea, select, [contenteditable="true"], [role="separator"], [role="slider"]',
      ) ||
      document.querySelector('dialog[open]:not(.word-sheet)')
    )
      return;
    // From the word with the focus, or else from the one on screen in the panel or the sheet.
    const focused = target?.closest<HTMLElement>('#reading [data-word-id]')?.dataset.wordId;
    const from = focused ?? (mobile && !wordChosen ? tabStop : selected.id);
    const index = study.words.findIndex((word) => word.id === from);
    const next = study.words[index + (event.key === 'ArrowLeft' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    setSelectedId(next.id);
    setWordChosen(true);
    setActiveAyah(next.ayah);
    if (!mobile || sheetOpen) replaceHash(wordAddress(next.id));
    if (!sheetOpen) revealWord(next.id, focused !== undefined);
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => latestStep.current(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
  // Topic examples and quiz questions open their word through the same #word=s:a:p location as deep
  // links. It is a new entry above the topic's or the quiz's, so Back returns there (as on mobile).
  const openWord = (id: string, topicTop?: number) => {
    const hash = wordAddress(id);
    if (topicTop !== undefined) recordTopicPlace({ top: topicTop, example: id });
    newEntry.current = { hash };
    setTopic(null);
    setVisit(true);
    setSheetOpen(mobile);
    setPos('all');
    setView('words');
    setLocationRequest(readLocation(hash));
  };
  // A new entry above the topic's, so Back returns to the topic dialog (as on mobile).
  const practiseTopic = (topicId: string, topicTop: number) => {
    recordTopicPlace({ top: topicTop, example: null });
    newEntry.current = {};
    forgetPlace('quiz');
    setTopic(null);
    setVisit(false);
    setSheetOpen(false);
    setPractice({ topicId });
    setView('practice');
  };
  const goToAyah = (number: number) => {
    setActiveAyah(number);
    const firstWord = study?.words.find((word) => word.ayah === number);
    if (firstWord) setSelectedId(firstWord.id);
    setWordChosen(false);
    replaceHash(`#${placeAddress(locationRequest.surah, number)}`);
    bringTo(number);
  };
  const openView = (next: StudyView) => {
    if (next === view) return;
    const screen = { practice: currentPractice, topic: null, sheet: false, visit: false };
    returnTo({ view: next, ...screen }, () => {
      setSheetOpen(false);
      setVisit(false);
      setView(next);
    });
  };

  return (
    <UrduFontContext value={fonts.urduFont}>
      <a
        className="skip-link ui"
        lang={language}
        dir={direction}
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          const word = document.querySelector<HTMLElement>('#reading [data-word-id][tabindex="0"]');
          (view === 'words' && word ? word : document.getElementById('main'))?.focus();
        }}
      >
        {ui.skipToContent}
      </a>
      <header
        ref={header}
        className={`site-header ui ${inQuiz ? 'over-quiz' : ''}`}
        lang={language}
        dir={direction}
      >
        <a
          className="brand"
          href="./"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            openView('words');
          }}
        >
          <img className="brand-mark" src="/brand/logo.png" width="44" height="44" alt="" />
          <span>{ui.appName}</span>
        </a>
        <LanguageButton {...interfaceLanguage} />
      </header>
      <main className="page-shell" id="main" tabIndex={-1}>
        <Activity mode={shown('words')}>
          <h1 className="sr-only">{getSurahTitle(locationRequest.surah, language)}</h1>
          <div className="study-sticky" ref={stickyArea}>
            <section
              className="lesson-toolbar ui"
              lang={language}
              dir={direction}
              aria-label={ui.study}
            >
              <CollectionPicker
                language={language}
                mode={collectionMode}
                surahNumber={locationRequest.surah}
                ayahNumber={activeAyah}
                onSelect={(mode, surahNumber, startAyah) => {
                  setCollectionMode(mode);
                  setActiveAyah(startAyah);
                  replaceHash(`#${placeAddress(surahNumber, startAyah)}`);
                  setLocationRequest({
                    surah: surahNumber,
                    word: null,
                    ayah: startAyah > 1 ? startAyah : null,
                  });
                  window.scrollTo({ top: 0, behavior: 'instant' });
                }}
              />
              <AyahPicker
                language={language}
                ayahs={study?.ayahs.map((ayah) => ayah.number) ?? []}
                current={study ? activeAyah : ayahToCome}
                disabled={!study}
                onSelect={goToAyah}
              />
              {layout.grammar && (
                <button
                  ref={filterTrigger}
                  type="button"
                  aria-label={pos === 'all' ? ui.filters : `${ui.filters}${ui.comma}${filterLabel}`}
                  title={ui.filters}
                  className={`filter-trigger ${filtersOpen || filtersActive ? 'active' : ''}`}
                  aria-expanded={filtersOpen}
                  aria-controls="filter-panel"
                  onClick={() => setFiltersOpen((value) => !value)}
                >
                  <ListFilter size={22} aria-hidden="true" />
                  <span className="filter-label">{ui.filters}</span>
                  {filtersActive && <i className="active-filter-dot" />}
                </button>
              )}
            </section>
            {layout.grammar && filtersOpen ? (
              <section
                className="filter-panel ui"
                id="filter-panel"
                lang={language}
                dir={direction}
                aria-label={ui.filters}
              >
                <div className="filter-heading">
                  <h2>{ui.wordType}</h2>
                  <span
                    className={`filter-feedback ${matches.size === 0 ? 'empty' : ''}`}
                    role="status"
                  >
                    {filtering && matchCount}
                  </span>
                  {filtersActive && (
                    <button type="button" className="text-button" onClick={resetFilters}>
                      {ui.reset}
                    </button>
                  )}
                </div>
                <div className="filters" role="group" aria-label={ui.wordType}>
                  {filters.map((filter) => (
                    <button
                      type="button"
                      key={filter.id}
                      data-pos={filter.id}
                      aria-pressed={pos === filter.id}
                      className={pos === filter.id ? 'active' : ''}
                      onClick={() => setPos(filter.id)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
                <label className="switch-row">
                  <span>{ui.wordMeanings}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={meanings}
                    onChange={(event) => setMeanings(event.target.checked)}
                  />
                  <span className="switch-track" aria-hidden="true" />
                </label>
              </section>
            ) : (
              filtering &&
              study && (
                <div className="filter-summary ui" lang={language} dir={direction}>
                  <span className={`filter-feedback ${matches.size === 0 ? 'empty' : ''}`}>
                    {`${filterLabel}${ui.separator}${matchCount}`}
                  </span>
                  <button type="button" className="text-button" onClick={resetFilters}>
                    {ui.reset}
                  </button>
                </div>
              )
            )}
          </div>
          {!study ? (
            <LoadState language={language} error={error} onRetry={retry} />
          ) : (
            <SplitPane
              className="study-layout"
              dir="rtl"
              lang="ur"
              enabled={!mobile}
              label={ui.resizePanels}
              labelLang={language}
              controls="word-detail-panel"
              reading={
                <div className="reading-column">
                  <Reading
                    study={study}
                    language={language}
                    // The panel always shows a word. Where it opens in a sheet, none is marked at first.
                    selectedId={mobile && !wordChosen ? null : selected!.id}
                    meanings={meanings}
                    filtering={filtering}
                    matches={matches}
                    layout={layout}
                    translationId={translationId}
                    quranFont={quranFont}
                    textSizes={textSize.textSizes}
                    stickyHeight={stickyHeight}
                    tabStop={tabStop}
                    onSelect={selectWord}
                    onScroll={scrolledTo}
                    onNewLines={keepPlace}
                  />
                </div>
              }
              detail={
                !mobile && (
                  <aside
                    className={`word-detail ${headerGone ? 'tall' : ''}`}
                    id="word-detail-panel"
                    aria-label={ui.wordStudy}
                  >
                    <WordDetail
                      word={selected!}
                      study={study}
                      language={language}
                      quranFont={quranFont}
                      translationId={translationId}
                      onSelect={selectWord}
                      onTopic={openTopic}
                      shown={arrived}
                      place={wordPlace}
                      onBack={visit ? () => stepBack(() => setVisit(false)) : undefined}
                    />
                  </aside>
                )
              }
            />
          )}
          {study && mobile && (
            <WordSheet
              shown={sheetShown}
              onClose={closeWord}
              onClosed={() => returnToWord.current()}
            >
              <WordDetail
                word={selected!}
                study={study}
                language={language}
                quranFont={quranFont}
                translationId={translationId}
                onSelect={selectWord}
                onTopic={openTopic}
                shown={sheetShown}
                place={wordPlace}
                onClose={closeWord}
              />
            </WordSheet>
          )}
        </Activity>
        {opened.includes('practice') && (
          <Activity mode={shown('practice')}>
            <PracticeGrammar
              language={language}
              quranFont={quranFont}
              selection={practice}
              onSelect={selectPractice}
              onOpenTopic={openTopic}
              onOpenWord={openWord}
              reviews={reviews}
            />
          </Activity>
        )}
        {opened.includes('settings') && (
          <Activity mode={shown('settings')}>
            <SettingsView
              study={study ?? null}
              interfaceLanguage={interfaceLanguage}
              theme={theme}
              readingLayout={readingLayout}
              translation={translation}
              textSize={textSize}
              fonts={fonts}
            />
          </Activity>
        )}
        {topic && (
          <TopicDialog
            key={topic.id}
            topicId={topic.id}
            language={language}
            returnFocus={topic.trigger}
            place={topic.place}
            onClose={closeTopic}
            onWord={openWord}
            onPractice={practiseTopic}
            reviews={reviews}
            translationId={translationId}
            quranFont={quranFont}
          />
        )}
      </main>
      {/* As in the phone apps, a quiz has only Back: a tab beside its buttons would end it. */}
      <nav
        className="bottom-nav ui"
        hidden={inQuiz}
        lang={language}
        dir={direction}
        aria-label={ui.mainMenu}
      >
        {(
          [
            { id: 'words', label: ui.study, Icon: BookOpen },
            { id: 'practice', label: ui.practiceGrammar, Icon: GraduationCap },
            { id: 'settings', label: ui.settings, Icon: SlidersHorizontal },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            className={view === id ? 'active' : ''}
            aria-label={label}
            title={label}
            aria-current={view === id ? 'page' : undefined}
            onClick={() => openView(id)}
          >
            <Icon size={24} aria-hidden="true" />
            <span className="nav-label">{label}</span>
          </button>
        ))}
      </nav>
    </UrduFontContext>
  );
}
