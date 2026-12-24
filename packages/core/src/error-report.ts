/**
 * Error reports: what the phone app and the website send to the API when something breaks, and what
 * the API stores (apps/api/src/error-log.ts). A report says what failed, never who was using the
 * app: no name, settings, answers, location or device identifier. The privacy policy (legal.ts)
 * lists exactly these fields for readers, so change both together.
 */

/**
 * crash    an uncaught error stopped the app (or the API process)
 * error    an uncaught error, but the app carried on
 * screen   a screen could not be drawn; the reader saw the error screen
 * handled  the app noticed the failure itself, e.g. a chapter that did not load
 * closed   the app was in use and ended without a JavaScript error: usually a crash in native code
 */
export const errorKinds = ['crash', 'error', 'screen', 'handled', 'closed'] as const;
export type ErrorKind = (typeof errorKinds)[number];

export const errorPlatforms = ['android', 'ios', 'web', 'api'] as const;
export type ErrorPlatform = (typeof errorPlatforms)[number];

export interface ErrorReport {
  /** Random for every report, so a report that is sent twice is stored once. */
  readonly id: string;
  /** When it happened (ISO 8601, UTC). */
  readonly at: string;
  readonly kind: ErrorKind;
  readonly platform: ErrorPlatform;
  readonly appVersion: string;
  /** System version on a phone, browser on the website. */
  readonly system: string;
  /** Phone model, where the system gives one. */
  readonly device: string | null;
  /** The screen that was open, e.g. "/word/2:255:1". */
  readonly screen: string | null;
  /** The part of the app that noticed the failure, e.g. "study". */
  readonly area: string | null;
  readonly message: string;
  readonly stack: string | null;
}

/** Longest text kept per field; longer text is cut. */
export const errorReportLimits = { short: 200, message: 500, stack: 6000, batch: 20 } as const;

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** ISO 8601. Years outside 1000-2999 are left out: Postgres refuses some that JavaScript accepts. */
const timePattern = /^[12]\d{3}-\d{2}-\d{2}T/;

/**
 * Removes what could point to a person or an installation (account names and container ids in file
 * paths) and characters Postgres cannot store (NUL, half of a surrogate pair).
 */
export function cleanErrorText(text: string, limit: number): string {
  return (
    text
      .slice(0, limit * 2)
      .replace(/(\/(?:Users|home)\/)[^/\s]+/g, '$1…')
      .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '…')
      .slice(0, limit)
      .replace(/\u0000/g, '')
      // With the u flag a pair counts as one character, so only halves are found. (No lookbehind:
      // Safari has it since 16.4 only, and there this function would throw.)
      .replace(/[\ud800-\udfff]/gu, '\ufffd')
  );
}

/** Message and stack of anything that can be thrown, including the errors that caused it. */
export function describeError(error: unknown): { message: string; stack: string | null } {
  if (!(error instanceof Error)) {
    let text: string;
    try {
      text = typeof error === 'string' ? error : (JSON.stringify(error) ?? String(error));
    } catch {
      text = 'A value that is not an error was thrown';
    }
    return {
      message: cleanErrorText(text, errorReportLimits.message) || 'Unknown error',
      stack: null,
    };
  }
  const title = (value: Error) => `${value.name}: ${value.message}`;
  let stack = error.stack ?? '';
  let cause: unknown = error.cause;
  for (let depth = 0; cause instanceof Error && depth < 3; depth += 1) {
    stack += `\nCaused by ${cause.stack ?? title(cause)}`;
    cause = cause.cause;
  }
  return {
    message: cleanErrorText(title(error), errorReportLimits.message),
    stack: cleanErrorText(stack, errorReportLimits.stack) || null,
  };
}

/** Checks a report that came from outside, field by field. */
export function isErrorReport(value: unknown): value is ErrorReport {
  if (typeof value !== 'object' || value === null) return false;
  const report = value as Record<string, unknown>;
  const text = (field: unknown, limit: number) =>
    typeof field === 'string' && field.trim() !== '' && field.length <= limit;
  const optional = (field: unknown, limit: number) => field === null || text(field, limit);
  const { short, message, stack } = errorReportLimits;
  return (
    typeof report.id === 'string' &&
    idPattern.test(report.id) &&
    typeof report.at === 'string' &&
    report.at.length <= 30 &&
    timePattern.test(report.at) &&
    Number.isFinite(Date.parse(report.at)) &&
    errorKinds.includes(report.kind as ErrorKind) &&
    errorPlatforms.includes(report.platform as ErrorPlatform) &&
    text(report.appVersion, short) &&
    text(report.system, short) &&
    optional(report.device, short) &&
    optional(report.screen, short) &&
    optional(report.area, short) &&
    text(report.message, message) &&
    optional(report.stack, stack)
  );
}

export interface ErrorReporterOptions {
  readonly platform: ErrorPlatform;
  readonly appVersion: string;
  readonly system: string;
  readonly device?: string | null;
  /** Unsent reports as text, kept between launches. Synchronous: a crash may follow at once. */
  readonly load: () => string | null;
  readonly save: (reports: string) => void;
  /** Sends the JSON body and resolves with the HTTP status; rejects when there is no connection. */
  readonly post: (body: string) => Promise<number>;
}

export interface ErrorReportDetails {
  readonly area?: string;
  /** Both default to the present: the open screen, now. */
  readonly screen?: string | null;
  readonly at?: string;
}

export interface ErrorReporter {
  /** Records a failure and sends it when possible. Never throws. */
  report: (error: unknown, kind: ErrorKind, details?: ErrorReportDetails) => void;
  /** The screen named in later reports. */
  setScreen: (screen: string) => void;
  /** Sends what earlier attempts could not, e.g. after a crash or without a connection. */
  flush: () => Promise<void>;
}

const newId = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );

/**
 * Collects reports, keeps them until the API has them, and stays quiet when one fault repeats: each
 * is recorded once per session and screen, and a session records at most one batch and a crash.
 */
export function createErrorReporter(options: ErrorReporterOptions): ErrorReporter {
  const { platform, appVersion, system, device = null, load, save, post } = options;
  const { short, batch } = errorReportLimits;
  const seen = new Set<string>();
  let screen: string | null = null;
  let sending = false;

  /** The unsent reports while the storage refuses them (it is full, or blocked). */
  let unsaved: ErrorReport[] | null = null;
  const unsent = (): ErrorReport[] => {
    if (unsaved) return unsaved;
    try {
      const saved: unknown = JSON.parse(load() ?? '[]');
      return Array.isArray(saved) ? saved.filter(isErrorReport) : [];
    } catch {
      return [];
    }
  };
  const keep = (reports: readonly ErrorReport[]) => {
    const latest = reports.slice(-batch);
    try {
      save(JSON.stringify(latest));
      unsaved = null;
    } catch {
      unsaved = latest;
    }
  };
  const brief = (text: string | null) => (text && cleanErrorText(text, short).trim()) || null;

  const flush = async () => {
    if (sending) return;
    sending = true;
    try {
      // A second round sends what was reported meanwhile; storage that does not save cannot loop.
      for (let round = 0; round < 3; round += 1) {
        const reports = unsent();
        if (reports.length === 0) return;
        const status = await post(JSON.stringify({ reports }));
        // Sent, or refused for good (400, 413). Anything else is tried again later.
        if (!(status >= 200 && status < 300) && status !== 400 && status !== 413) return;
        const done = new Set(reports.map((report) => report.id));
        keep(unsent().filter((report) => !done.has(report.id)));
      }
    } catch {
      // No connection: the reports stay where they are.
    } finally {
      sending = false;
    }
  };

  return {
    setScreen: (next) => {
      screen = brief(next);
    },
    report: (error, kind, details = {}) => {
      try {
        const { message, stack } = describeError(error);
        const { area = null, at = new Date().toISOString() } = details;
        const where = details.screen === undefined ? screen : brief(details.screen);
        const key = JSON.stringify([kind, area, message, where]);
        if (seen.has(key) || (seen.size >= batch && kind !== 'crash')) return;
        seen.add(key);
        keep([
          ...unsent(),
          {
            id: newId(),
            at,
            kind,
            platform,
            appVersion: brief(appVersion) ?? 'unknown',
            system: brief(system) ?? 'unknown',
            device: brief(device),
            screen: where,
            area: brief(area),
            message,
            stack,
          },
        ]);
      } catch {
        // Reporting a failure must never cause another one.
        return;
      }
      void flush();
    },
    flush,
  };
}
