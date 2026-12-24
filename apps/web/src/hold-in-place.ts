import { readerActions } from './reader-input';

/** For scrolls that only bring the next step into view. */
export const calmScroll = (): ScrollBehavior =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

/** Where the app itself has put the page last. */
let put = -1;

/** Every move of the page that is not the reader's, except to the top of a screen. */
export function movePage(move: () => void) {
  move();
  put = window.scrollY;
}

/** Whether the page is where the app has put it. */
export const isPagePut = () => window.scrollY === put;

/** How often a place is set, once in each frame. */
const times = 5;
let hold: { left: number; readonly actions: number; readonly place: () => void } | null = null;

/**
 * Scrolls with `place` and repeats it in the next frames: the ayahs around the target get their real
 * height only then (styles.css, .windowed) and can push it away. It must scroll instantly, as a
 * smooth scroll passes ayahs that still have an estimated height and ends somewhere else. Whatever
 * the reader does ends it, so the page never pulls against them. `ended` runs in the frame after the
 * last time.
 */
export function holdInPlace(place: () => void, ended?: () => void) {
  const own = { left: times, actions: readerActions(), place };
  hold = own;
  const step = () => {
    if (hold === own && own.left > 0 && own.actions === readerActions()) {
      own.left -= 1;
      movePage(place);
      requestAnimationFrame(step);
      return;
    }
    if (hold === own) hold = null;
    ended?.();
    // Chrome does not report the last scroll if it has moved the page itself in the same frame.
    window.dispatchEvent(new Event('scroll'));
  };
  step();
}

/**
 * Lays out the ayahs that will be on the screen with this one, which a long Surah leaves out until
 * then (styles.css, .windowed). Otherwise they get their real height only after the page has been
 * put there, and Safari shows the place somewhere else first. Returns what ends it.
 */
export function layOutAround(element: Element) {
  const ayah = element.closest<HTMLElement>('.windowed .ayah');
  if (!ayah) return () => {};
  const around = [ayah];
  ayah.style.contentVisibility = 'visible';
  for (const next of ['previousElementSibling', 'nextElementSibling'] as const) {
    let room = window.innerHeight;
    for (let one = ayah[next]; one instanceof HTMLElement && room > 0; one = one[next]) {
      one.style.contentVisibility = 'visible';
      room -= one.offsetHeight;
      around.push(one);
    }
  }
  return () => around.forEach((one) => (one.style.contentVisibility = ''));
}

/**
 * The text has got other lines. If the page is just being held in a place, it is put there again at
 * once, before it is painted, and held for as many frames again. The answer is then yes: where the
 * page is on the way there is nobody's place.
 */
export function holdLonger() {
  if (hold?.actions !== readerActions()) return false;
  hold.left = times;
  movePage(hold.place);
  return true;
}
