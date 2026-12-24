import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import { createErrorReporter, type ErrorKind } from '@quran-grammar/core';

/**
 * Crash and error reports from this phone to the project's API, which stores them in the home-server
 * Supabase. The report format, the privacy rules and the queue are in
 * packages/core/src/error-report.ts. This is the app's only network request.
 *
 * Covered: uncaught JavaScript errors, unhandled promise rejections, screens that cannot be drawn
 * (components/error-screen.tsx), failures the app handles itself, and an app that was in use and
 * ended without any of these, which is how a crash in native code looks from the next launch.
 * A drawing error outside every error boundary appears only that way, too.
 */

/** A development build reports nothing unless EXPO_PUBLIC_API_URL names an API to test with. */
const apiUrl = (
  process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? '' : 'https://quran-grammar.659.duckdns.org')
).replace(/\/$/, '');

/** The key-value store of expo-sqlite, because it can save synchronously just before a crash. */
const unsentKey = 'quran-grammar:error-reports';
const inUseKey = 'quran-grammar:in-use';

async function post(body: string): Promise<number> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`${apiUrl}/api/v1/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
    });
    return response.status;
  } finally {
    clearTimeout(timeout);
  }
}

const reporter = createErrorReporter({
  appVersion: Constants.expoConfig?.version ?? 'unknown',
  // Never Constants.deviceName: people put their own name in it.
  ...(Platform.OS === 'android'
    ? {
        platform: 'android',
        system: `Android ${Platform.constants.Release} (API ${Platform.Version})`,
        device: `${Platform.constants.Manufacturer} ${Platform.constants.Model}`,
      }
    : {
        platform: 'ios',
        system: `iOS ${Platform.Version}`,
        device: Platform.OS === 'ios' && Platform.isPad ? 'iPad' : 'iPhone',
      }),
  load: () => Storage.getItemSync(unsentKey),
  save: (reports) => Storage.setItemSync(unsentKey, reports),
  post,
});

export function reportError(error: unknown, kind: ErrorKind, area?: string) {
  if (apiUrl) reporter.report(error, kind, { area });
}

let route = '/';
let tab = '';
let screen = '/';
let recording = false;

/** How often in a row the app has ended while it was in use, up to this launch. */
let badEndings = 0;

/** What the app opens by itself may be the reason, and would then end it at every launch. */
export const keepsEnding = () => badEndings > 1;

/** Kept while the app is in use, so the next launch can tell that it did not end normally. */
type UseMark = { at: string; screen: string; badEndings: number; reported?: boolean };
const useMark = (reported?: boolean) =>
  JSON.stringify({
    at: new Date().toISOString(),
    screen,
    badEndings,
    reported,
  } satisfies UseMark);

let writes: Promise<unknown> = Promise.resolve();
function markInUse(inUse: boolean) {
  if (!inUse) badEndings = 0;
  const mark = useMark();
  writes = writes
    .then(() => (inUse ? Storage.setItem(inUseKey, mark) : Storage.removeItem(inUseKey)))
    .catch(() => undefined);
}

/** The route and, on the home screen, the tab named in reports. */
export function setReportedScreen(change: { route?: string; tab?: string }) {
  if (!apiUrl) return;
  route = change.route ?? route;
  tab = change.tab ?? tab;
  const next = route === '/' && tab ? `/ (${tab})` : route;
  if (next === screen) return;
  screen = next;
  reporter.setScreen(screen);
  if (recording && AppState.currentState === 'active') markInUse(true);
}

function reviewLastSession() {
  try {
    // Not getItem: it would open the store in a transaction of its own, and whatever else reads the
    // store at the launch (reading-place.ts) would fail in the middle of it.
    const last = Storage.getItemSync(inUseKey);
    if (last) {
      const {
        at,
        screen: lastScreen,
        badEndings: before = 0,
        reported,
      } = JSON.parse(last) as UseMark;
      badEndings = before + 1;
      // At once, in case this session does not last either.
      if (reported) void reporter.flush();
      else
        reporter.report('The app closed while it was in use', 'closed', { screen: lastScreen, at });
    }
  } catch {
    // Nothing readable is left from the last session.
  }
  recording = true;
  markInUse(AppState.currentState === 'active');
  AppState.addEventListener('change', (state) => {
    markInUse(state === 'active');
    if (state === 'active') void reporter.flush();
  });
  // After the first screen, so sending never slows the launch.
  setTimeout(() => void reporter.flush(), 3000);
}

let started = false;

/** Installs the handlers, once, before the first screen. Existing handlers keep working. */
export function startErrorReports() {
  if (started || !apiUrl) return;
  started = true;
  reporter.setScreen(screen);
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    reporter.report(error, isFatal ? 'crash' : 'error');
    if (isFatal) {
      // This crash is recorded; the next launch must not report it again as "closed".
      recording = false;
      try {
        Storage.setItemSync(inUseKey, useMark(true));
      } catch {
        // The extra report does no harm.
      }
    }
    previous(error, isFatal);
  });
  // React Native watches for unhandled rejections in development only.
  if (!__DEV__)
    (
      HermesInternal as {
        enablePromiseRejectionTracker?: (options: {
          allRejections: boolean;
          onUnhandled: (id: number, error: unknown) => void;
        }) => void;
      } | null
    )?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onUnhandled: (_id, error) => reporter.report(error, 'error', { area: 'promise' }),
    });
  reviewLastSession();
}
