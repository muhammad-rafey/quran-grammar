import { createErrorReporter, type ErrorKind } from '@quran-grammar/core';
import { version } from '../package.json';

/**
 * Error reports from the website to the API (POST /api/v1/errors). The report format, the privacy
 * rules and the queue are shared with the phone app: packages/core/src/error-report.ts.
 */
const unsentKey = 'quran-grammar.error-reports';
const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const reporter = createErrorReporter({
  platform: 'web',
  appVersion: version,
  system: navigator.userAgent,
  load: () => localStorage.getItem(unsentKey),
  save: (reports) => {
    if (reports === '[]') localStorage.removeItem(unsentKey);
    else localStorage.setItem(unsentKey, reports);
  },
  post: async (body) => {
    const response = await fetch(`${base}/api/v1/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    return response.status;
  },
});

export function reportError(error: unknown, kind: ErrorKind, area?: string) {
  reporter.report(error, kind, { area, screen: `${location.pathname}${location.hash}` });
}

/** Browser extensions run in the page too; their faults are not ours. */
const fromExtension = (error: unknown) =>
  error instanceof Error && /-extension:\/\//.test(error.stack ?? '');

export function startErrorReports() {
  window.addEventListener('error', (event) => {
    // Without an error object it is a notice (ResizeObserver) or another site's script: no details.
    if (event.error && !fromExtension(event.error)) reportError(event.error, 'error');
  });
  window.addEventListener('unhandledrejection', (event) => {
    const aborted = event.reason instanceof Error && event.reason.name === 'AbortError';
    if (!aborted && !fromExtension(event.reason)) reportError(event.reason, 'error', 'promise');
  });
  // What an earlier visit could not send.
  window.addEventListener('load', () => void reporter.flush());
}
