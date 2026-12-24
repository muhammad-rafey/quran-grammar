import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { isWebKit, onFontsLoaded } from './browser';
import { holdInPlace, holdLonger, isPagePut, layOutAround } from './hold-in-place';
import { leftAt, useLeftAt } from './left-at';
import { readerActions } from './reader-input';

/** Something on the screen, how far its top was below the beginning of the text, and its height. */
interface Anchor {
  readonly name: string;
  readonly top: number;
  readonly height: number;
}

interface Place {
  readonly y: number;
  readonly anchor?: Anchor;
}

/**
 * The name of a word, an ayah, a topic or a card. Another reading layout, the way back from a quiz
 * and a reload draw them anew, with the same name.
 */
const nameOf = (element: HTMLElement) => element.dataset.wordId ?? element.id;
const find = (name: string) =>
  document.getElementById(name) ??
  document.querySelector<HTMLElement>(`#reading [data-word-id="${name}"]`);

interface Options {
  /** What stands at the top of the screen: an ayah, a word of a long ayah, or a card. */
  readonly anchor: () => HTMLElement | null;
  /** How far down the window the text begins, below the toolbar. */
  readonly textTop: () => number;
  /** The screen goes to another place by itself, such as the word that a link names. */
  readonly movesItself: boolean;
  /** What the reader has chosen with the keyboard: it stays in view. */
  readonly inView: () => Element | null;
  /** Puts the page once more where the app has put it last, if the reader is still there. */
  readonly placeAgain: () => boolean;
}

/**
 * All screens scroll the same window. Each keeps its own place in it, so the reader comes back to
 * where they were, as with the tabs of the phone apps; a screen shown for the first time starts at
 * the top. The place is a point in what stands there, because lines break elsewhere after a change
 * of the text size or of the width, as when a phone is turned.
 */
export function useScrollPlaces(screen: string, options: Options) {
  // After a reload each opens where it was left. (A quiz begins again.)
  const places = useRef<Map<string, Place>>(null!);
  places.current ??= new Map(
    Object.entries(leftAt<Record<string, Place>>('places') ?? {}).filter(
      ([name]) => name !== 'quiz',
    ),
  );
  useLeftAt('places', () => Object.fromEntries(places.current));
  const shown = useRef(screen);
  const latest = useRef(options);
  latest.current = options;
  /** On the way back to this place: what is on the screen meanwhile is not the reader's place. */
  const target = useRef<Place | null>(null);
  /** The page has been put back there, and the reader has not gone on. */
  const restored = useRef<Place | null>(null);
  /** How far down the page is from there. */
  const distance = (element: HTMLElement, { top, height }: Anchor) => {
    const box = element.getBoundingClientRect();
    // The part of it that has passed is the same, whatever its height is now.
    const wanted = top < 0 ? (top / height) * box.height : top;
    return box.top - latest.current.textTop() - wanted;
  };
  const goBackTo = useCallback((place: Place, fromElsewhere = false) => {
    const { anchor } = place;
    const element = anchor && find(anchor.name);
    if (!element) return false;
    target.current = place;
    // Not when its lines change: Safari then can leave out the words of an ayah on the screen.
    const ended = fromElsewhere ? layOutAround(element) : null;
    holdInPlace(
      () => {
        // Safari cuts off the fraction of a pixel: the text would go down a little each time.
        window.scrollBy({ top: Math.round(distance(element, anchor)), behavior: 'instant' });
        latest.current.inView()?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      },
      () => {
        ended?.();
        if (target.current !== place) return;
        target.current = null;
        restored.current = place;
      },
    );
    return true;
  }, []);
  /** Brings the reader's place back after the text has got other lines. */
  const keepPlace = useCallback(() => {
    if (holdLonger()) return;
    const place = places.current.get(shown.current);
    if (place) goBackTo(place);
  }, [goBackTo]);
  useLayoutEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    if (latest.current.movesItself) return;
    const place = places.current.get(screen) ?? { y: 0 };
    window.scrollTo({ top: place.y, behavior: 'instant' });
    goBackTo(place, true);
  }, [screen, goBackTo]);
  // Not the browser: what it has kept is from a moment when the next screen was already there, or
  // when the ayahs above had only an estimated height. And Safari moves the page when something
  // above the text gets higher, such as the filters, but not back again.
  useEffect(() => {
    history.scrollRestoration = 'manual';
    if (isWebKit) document.documentElement.style.setProperty('overflow-anchor', 'none');
  }, []);
  /** After a reload: puts the screen where it was left, if that is known and is there again. */
  const reopen = useCallback(() => {
    const place = places.current.get(shown.current);
    return !!place && goBackTo(place, true);
  }, [goBackTo]);
  // A screen that does not move itself: once its content is there again.
  useEffect(() => {
    if (latest.current.movesItself || !places.current.has(shown.current)) return;
    const actions = readerActions();
    const observer = new ResizeObserver(() => {
      if (actions !== readerActions() || reopen()) observer.disconnect();
    });
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [reopen]);
  useEffect(() => {
    const root = document.documentElement;
    let width = root.clientWidth;
    let scrolled = 0;
    const keep = () => {
      if (!isPagePut()) scrolled = performance.now();
      if (target.current || root.clientWidth !== width) return;
      // Still the same place, although other words can stand at the top now. With each new width
      // the text would move by a part of a line otherwise, always in the same direction.
      const place = places.current.get(shown.current);
      if (place?.anchor && place === restored.current) {
        const same = find(place.anchor.name);
        if (same && Math.abs(distance(same, place.anchor)) < 2) {
          restored.current = { ...place, y: window.scrollY };
          places.current.set(shown.current, restored.current);
          return;
        }
      }
      restored.current = null;
      const element = latest.current.anchor();
      const box = element?.getBoundingClientRect();
      // From the toolbar, which can get higher: Safari then moves the text down with it, and does
      // not report that.
      const top = (box?.top ?? 0) - latest.current.textTop();
      places.current.set(shown.current, {
        y: window.scrollY,
        ...(element &&
          box?.height && { anchor: { name: nameOf(element), top, height: box.height } }),
      });
    };
    const resized = () => {
      if (root.clientWidth === width) return;
      width = root.clientWidth;
      keepPlace();
    };
    // Fonts that arrive late. While the reader is scrolling, this would only pull the page back.
    const stopFonts = onFontsLoaded(() => {
      if (holdLonger() || latest.current.placeAgain()) return;
      if (performance.now() - scrolled > 200) keepPlace();
    });
    window.addEventListener('scroll', keep, { passive: true });
    window.addEventListener('resize', resized);
    return () => {
      stopFonts();
      window.removeEventListener('scroll', keep);
      window.removeEventListener('resize', resized);
    };
  }, [keepPlace]);
  return {
    /** Lets a screen start at the top the next time it is shown. */
    forgetPlace: useCallback((name: string) => void places.current.delete(name), []),
    keepPlace,
    reopen,
  };
}
