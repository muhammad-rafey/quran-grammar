import type { PracticeFilter } from './use-api';

export type StudyView = 'words' | 'practice' | 'settings';

/**
 * Browser history, so the browser's Back button (and the back gesture of a phone) does what the Back
 * and Close buttons in the page do. Whatever opens above a screen pushes an entry: a quiz, a grammar
 * topic, the word of an example or a question and, where words open in a sheet, every word. Any
 * other change (tabs, the next word, hash links) replaces the current one. The entry records what
 * was on screen, and popstate restores it. Only a word has an address of its own (#word=); the
 * address of all other screens is the place in Study.
 */
export type HistoryScreen = {
  readonly view: StudyView;
  /** practiceKey() of the open quiz. */
  readonly practice: string | null;
  /** The open grammar topic dialog. */
  readonly topic: string | null;
  /** A word is open in the sheet of small screens. */
  readonly sheet: boolean;
  /** Study shows the word of an example or a question; Back returns to its topic or quiz. */
  readonly visit: boolean;
};
/** Where the reader left a topic for one of its examples or its quiz. */
export interface TopicPlace {
  /** How far it was scrolled. */
  readonly top: number;
  /** The word of the example that was opened. */
  readonly example: string | null;
}
/** A word's page, and how far it was scrolled. */
export interface WordPlace {
  readonly id: string;
  readonly top: number;
}
export type HistoryEntry = HistoryScreen & {
  readonly qgScreen: 1;
  /** The screen that Back returns to, if this app opened the present one above it. */
  readonly below: HistoryScreen | null;
  readonly place: TopicPlace | null;
  /**
   * The word's page from which the topic was opened, also for the quiz of that topic. Beside the
   * text a word stays open while the reader goes on, and the address names the ayah in view.
   */
  readonly word: WordPlace | null;
};

const views: readonly unknown[] = ['words', 'practice', 'settings'];

export function practiceKey(filter: PracticeFilter | null): string | null {
  if (!filter) return null;
  return 'set' in filter ? `set:${filter.set}` : `topic:${filter.topicId}`;
}

export function practiceFilter(key: string | null): PracticeFilter | null {
  if (key === 'set:fatihah') return { set: 'fatihah' };
  if (key?.startsWith('topic:') && key.length > 6) return { topicId: key.slice(6) };
  return null;
}

function readScreen(value: unknown): HistoryScreen | null {
  const { view, practice, topic, sheet, visit } = (value ?? {}) as Partial<HistoryScreen>;
  if (!view || !views.includes(view)) return null;
  return {
    view,
    practice: typeof practice === 'string' ? practice : null,
    topic: typeof topic === 'string' ? topic : null,
    sheet: sheet === true,
    visit: visit === true,
  };
}

function readTopicPlace(value: unknown): TopicPlace | null {
  const { top, example } = (value ?? {}) as Partial<TopicPlace>;
  if (typeof top !== 'number') return null;
  return { top, example: typeof example === 'string' ? example : null };
}

function readWordPlace(value: unknown): WordPlace | null {
  const { id, top } = (value ?? {}) as Partial<WordPlace>;
  return typeof id === 'string' && typeof top === 'number' ? { id, top } : null;
}

/** history.state when this app wrote it, else null (a new #hash entry or another page's state). */
export function readEntry(state: unknown): HistoryEntry | null {
  const { qgScreen, below, place, word } = (state ?? {}) as Partial<HistoryEntry>;
  const screen = readScreen(state);
  if (qgScreen !== 1 || !screen) return null;
  return {
    qgScreen,
    ...screen,
    below: readScreen(below),
    place: readTopicPlace(place),
    word: readWordPlace(word),
  };
}

export function sameScreen(a: HistoryScreen, b: HistoryScreen): boolean {
  return (
    a.view === b.view &&
    a.practice === b.practice &&
    a.topic === b.topic &&
    a.sheet === b.sheet &&
    a.visit === b.visit
  );
}

type Method = 'pushState' | 'replaceState';
/** A change that the browser has refused. */
let late: { readonly method: Method; readonly timer: ReturnType<typeof setTimeout> } | undefined;

function forgetLate() {
  clearTimeout(late?.timer);
  late = undefined;
}

/**
 * Browsers refuse a great many changes within seconds, e.g. while an arrow key is held: Safari with
 * an exception, Chrome in silence. The page goes on, and the address follows a little later.
 */
function change(method: Method, state: unknown, hash?: string) {
  forgetLate();
  try {
    history[method](state, '', hash);
    if (hash === undefined || location.hash === hash) return;
  } catch {
    // See below.
  }
  const entry = history.state;
  const again = () => {
    if (history.state === entry) change(method, state, hash);
  };
  late = { method, timer: setTimeout(again, 1000) };
}

/** What was opened above the screen before: a word has an address, a topic can come from one. */
export interface NewEntry {
  readonly hash?: string;
  readonly word?: WordPlace;
}

/**
 * Record `screen` in history: a new entry with `push`, otherwise in place. Nothing is written when
 * the current entry already shows it (e.g. right after popstate). Returns the entry that history has
 * now.
 */
export function recordScreen(screen: HistoryScreen, push: NewEntry | null) {
  const current = readEntry(history.state);
  if (current && sameScreen(current, screen)) {
    // What the browser would not let open above it has been closed again.
    if (late?.method === 'pushState') forgetLate();
    return current;
  }
  const below = push ? readScreen(current) : (current?.below ?? null);
  const place = (!push && current?.topic === screen.topic && current.place) || null;
  const word = push?.word ?? (push?.hash ? null : (current?.word ?? null));
  const entry: HistoryEntry = { qgScreen: 1, ...screen, below, place, word };
  change(push ? 'pushState' : 'replaceState', entry, push?.hash);
  return readEntry(history.state);
}

/** Before something opens above a topic: Back shows the topic where it was read. */
export function recordTopicPlace(place: TopicPlace) {
  const current = readEntry(history.state);
  if (current) change('replaceState', { ...current, place });
}

/** The state of the entry being left: a double click must not go back twice. */
let leaving: unknown = null;

/**
 * The Back and Close buttons of what lies above another screen: the browser's Back when this app
 * opened it there (popstate then restores the screen below), else `fallback`.
 */
export function stepBack(fallback: () => void) {
  if (!readEntry(history.state)?.below) return fallback();
  if (history.state === leaving) return;
  leaving = history.state;
  history.back();
}

/**
 * Shows `screen` in place with `show`, or steps back to it when it is right below: twice in a row,
 * the browser's Back would seem to do nothing.
 */
export function returnTo(screen: HistoryScreen, show: () => void) {
  const below = readEntry(history.state)?.below;
  if (below && sameScreen(below, screen)) stepBack(show);
  else show();
}

/** Change the #hash of the current entry and keep its recorded screen. */
export function replaceHash(hash: string) {
  change('replaceState', history.state, hash);
}
