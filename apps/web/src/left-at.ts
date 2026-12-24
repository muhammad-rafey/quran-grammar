import { useEffect, useRef } from 'react';

/**
 * Where the reader was on the screens and in the dialogs when they left the page, for a reload: it
 * then opens exactly there. (A phone also loads a tab again that it had put away.)
 */
const key = 'quran-grammar.left-at';

type Places = Readonly<Partial<Record<string, unknown>>>;

function read(): Places {
  try {
    const left = JSON.parse(sessionStorage.getItem(key) ?? 'null') as {
      readonly address: string;
      readonly places: Places;
    } | null;
    // Another address in the same tab is another visit, and has no state yet.
    return left && history.state && left.address === location.hash ? left.places : {};
  } catch {
    return {};
  }
}

const left = read();
const now = new Map<string, () => unknown>();

// On the window: after use-reading-place.ts has changed the address. (The privacy page has no such
// places, and must leave alone what the page before it has saved.)
window.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden' || !now.size) return;
  const places = Object.fromEntries([...now].map(([name, place]) => [name, place()]));
  try {
    sessionStorage.setItem(key, JSON.stringify({ address: location.hash, places }));
  } catch {
    // Without storage a reload opens the screens at the top.
  }
});

/** What `name` was when the page was left, if this is the same page again. */
export const leftAt = <Place>(name: string) => left[name] as Place | null | undefined;

/** Keeps `place` for a reload, while the component is on screen. */
export function useLeftAt(name: string, place: () => unknown) {
  const latest = useRef(place);
  latest.current = place;
  useEffect(() => {
    const own = () => latest.current();
    now.set(name, own);
    return () => {
      if (now.get(name) === own) now.delete(name);
    };
  }, [name]);
}
