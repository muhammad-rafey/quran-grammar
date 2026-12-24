import { reportError } from './error-reports';
import { BadAnswer, fetchJson } from './fetch-json';

/** What is to blame when something could not be loaded: it decides what the reader is told. */
export type LoadError = 'connection' | 'server';

const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Load one resource of the API; `parse` returns null for data that is not valid. There is one silent
 * second try for what can pass. The server's own failures are reported, a lost connection is not.
 */
export async function loadResource<T>(
  path: string,
  parse: (payload: unknown) => T | null,
  controller: AbortController,
  area: string,
): Promise<{ readonly data: T } | { readonly error: LoadError }> {
  // Without it "Try again" would seem to do nothing when the answer is the same and comes at once.
  const shortest = pause(600);
  for (let tries = 2; ; tries -= 1) {
    try {
      const data = parse(await fetchJson(`${base}${path}`, controller));
      if (data === null) throw new BadAnswer('invalid data', true);
      return { data };
    } catch (error) {
      if (controller.signal.aborted) return { error: 'connection' };
      await shortest;
      const bad = error instanceof BadAnswer ? error : null;
      if (tries > 1 && !bad?.final) continue;
      if (!bad) return { error: 'connection' };
      reportError(`${path}: ${bad.message}`, 'handled', area);
      return { error: 'server' };
    }
  }
}
