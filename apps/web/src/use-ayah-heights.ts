import { useEffect, useRef, type RefObject } from 'react';
import { isWebKit, onFontsLoaded } from './browser';
import { movePage } from './hold-in-place';

/**
 * Safari draws off-screen ayahs late, but does not hold the page still when one above the screen
 * then turns out higher or lower than its placeholder. (It may say that it supports
 * overflow-anchor.)
 */
const pageJumps = () => isWebKit && CSS.supports('content-visibility', 'auto');

/** The height without padding and border: placeholders are measured so. */
function textHeight(ayah: HTMLElement) {
  const style = getComputedStyle(ayah);
  const { paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } = style;
  const frame = [paddingTop, paddingBottom, borderTopWidth, borderBottomWidth].map(parseFloat);
  return frame.reduce((height, part) => height - part, ayah.getBoundingClientRect().height);
}

/** Milliseconds of work at a time, between two pieces of it, and after a movement. */
const work = 10;
const pause = 16;
const rest = 150;

/**
 * Gives the ayahs above the screen their real heights before the reader comes to them, so that the
 * text does not jump while they scroll up a long Surah: the nearest ones first, in small pieces of
 * work. `look` names all that has an influence on the heights, except the width.
 *
 * The space above the first ayah takes up the difference, out of sight. Scrolling the page instead
 * would show: on an iPhone the toolbar is gone for a moment each time, a swipe ends there, and a
 * second scroll that follows at once is undone until the first one has been confirmed.
 */
export function useAyahHeights(
  card: RefObject<HTMLElement | null>,
  windowed: boolean,
  look: string,
) {
  const known = useRef({ look: '', width: 0, ayahs: new WeakSet<HTMLElement>() });
  useEffect(() => {
    const root = card.current;
    if (!root || !windowed || !pageJumps()) return;
    const ayahs = [...root.querySelectorAll<HTMLElement>('.ayah')];
    let timer = 0;
    let moved = performance.now();
    let touched = false;

    const forget = () => {
      known.current = { look, width: root.clientWidth, ayahs: new WeakSet() };
      for (const ayah of ayahs) ayah.style.containIntrinsicSize = '';
      root.style.marginTop = '';
    };
    const space = () => parseFloat(root.style.marginTop) || 0;
    const measure = () => {
      timer = 0;
      const start = performance.now();
      if (document.fonts.status === 'loading') return next(rest);
      const top = ayahs.findIndex((ayah) => ayah.getBoundingClientRect().bottom > 0);
      if (top < 0) return next(rest);
      const place = () => ayahs[top]!.getBoundingClientRect().top;
      const before = place();
      const unknown = ayahs
        .slice(0, top)
        .reverse()
        .filter((ayah) => !known.current.ayahs.has(ayah));
      while (unknown.length && performance.now() - start < work) {
        const some = unknown.splice(0, 4);
        for (const ayah of some) ayah.style.contentVisibility = 'visible';
        const heights = some.map(textHeight);
        some.forEach((ayah, index) => {
          ayah.style.containIntrinsicSize = `${heights[index]}px`;
          ayah.style.contentVisibility = '';
          known.current.ayahs.add(ayah);
        });
      }
      if (place() !== before) root.style.marginTop = `${space() + before - place()}px`;
      if (unknown.length) return next(pause);

      // Near the beginning, what is above the text comes into sight, so the page has to scroll.
      const near = ayahs[0]!.getBoundingClientRect().top > -3 * window.innerHeight;
      if (!near || Math.abs(space()) < 1) return;
      if (touched || ('ontouchstart' in window && start - moved < rest)) return next(rest);
      root.style.marginTop = '';
      // Whole pixels: Safari cuts off the rest here, and rounds it on the screen.
      const off = Math.floor(place() - before);
      movePage(() => window.scrollBy({ top: off, behavior: 'instant' }));
      if (place() !== before) root.style.marginTop = `${before - place()}px`;
    };
    const next = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, delay);
    };

    const scrolled = () => {
      // At the beginning without a rest on the way, e.g. after a tap on the clock of an iPhone.
      const first = root.style.marginTop && ayahs[0]!.getBoundingClientRect().top;
      if (first && (window.scrollY < 200 || first > -300)) root.style.marginTop = '';
      moved = performance.now();
      if (!timer) next(rest);
    };
    const touch = (event: TouchEvent) => {
      touched = event.touches.length > 0;
      moved = performance.now();
    };
    const again = () => {
      forget();
      next(rest);
    };
    const resized = new ResizeObserver(() => {
      if (root.clientWidth !== known.current.width) again();
    });
    if (known.current.look !== look || known.current.width !== root.clientWidth) forget();
    next(rest);
    resized.observe(root);
    window.addEventListener('scroll', scrolled, { passive: true });
    for (const type of ['touchstart', 'touchend', 'touchcancel'] as const)
      window.addEventListener(type, touch, { passive: true });
    const stopFonts = onFontsLoaded(again);
    return () => {
      window.clearTimeout(timer);
      root.style.marginTop = '';
      resized.disconnect();
      window.removeEventListener('scroll', scrolled);
      for (const type of ['touchstart', 'touchend', 'touchcancel'] as const)
        window.removeEventListener(type, touch);
      stopFonts();
    };
  }, [card, windowed, look]);
}
