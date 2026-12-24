import { useEffect, type RefObject } from 'react';
import { scrollerOf } from './components/modal';

/**
 * Keeps what the reader sees at the top of a lesson, a word's page or a list when it gets wider or
 * narrower, as when a phone is turned: the lines break elsewhere then. `parts` selects what the text
 * consists of, and `sheet` what is around it. The window has its own (use-scroll-places.ts).
 */
export function useKeptPlace(
  text: RefObject<HTMLElement | null>,
  { sheet, parts, open }: { sheet: string; parts: string; open: unknown },
) {
  useEffect(() => {
    const element = text.current;
    if (!element || !open) return;
    const around = element.closest<HTMLElement>(sheet) ?? element;
    let width = element.clientWidth;
    /** A part of the text, how far its top was below the beginning of the text, and its height. */
    let place: { part: Element; top: number; height: number } | null = null;
    /** Where the text begins on the screen: below the head, which stays when the whole sheet scrolls. */
    const start = () => {
      const page = scrollerOf(element, sheet);
      const head = page === element ? null : page.querySelector('.sheet-head, .topic-header');
      return head?.getBoundingClientRect().bottom ?? page.getBoundingClientRect().top;
    };
    /** How far down the text is from there. */
    const distance = ({ part, top, height }: NonNullable<typeof place>) => {
      const box = part.getBoundingClientRect();
      // The part of it that has passed is the same, whatever its height is now.
      const wanted = top < 0 ? (top / height) * box.height : top;
      return box.top - start() - wanted;
    };
    const remember = () => {
      if (element.clientWidth !== width || (place && Math.abs(distance(place)) < 2)) return;
      const top = start();
      const boxes = [...element.querySelectorAll(parts)].map(
        (part) => [part, part.getBoundingClientRect()] as const,
      );
      const [part, box] = boxes.find(([, { bottom }]) => bottom > top) ?? [];
      const atTop = scrollerOf(element, sheet).scrollTop <= 0;
      place = part && box && !atTop ? { part, top: box.top - top, height: box.height } : null;
    };
    const observer = new ResizeObserver(() => {
      if (!element.clientWidth || element.clientWidth === width) return;
      width = element.clientWidth;
      if (place) scrollerOf(element, sheet).scrollTop += distance(place);
    });
    observer.observe(element);
    around.addEventListener('scroll', remember, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      around.removeEventListener('scroll', remember, { capture: true });
    };
  }, [text, sheet, parts, open]);
}
