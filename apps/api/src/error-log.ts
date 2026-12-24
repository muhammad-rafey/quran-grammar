import pg from 'pg';
import {
  cleanErrorText,
  describeError,
  errorReportLimits,
  isErrorReport,
  type ErrorKind,
  type ErrorReport,
} from '@quran-grammar/core';
import { randomUUID } from 'node:crypto';
import { version } from '../package.json';
import type { Queryable } from './postgres-repository';

/**
 * Error reports from the phone app, the website and this API, kept in the home-server Supabase
 * (schema quran_grammar_logs, see db/error-log-sql.ts). They hold no personal data; the sender's
 * address is used for the rate limit below and never stored.
 */
export interface ErrorLog {
  /** Stores the reports, if any, and deletes the ones that are too old. */
  record(reports: readonly ErrorReport[]): Promise<void>;
}

/** The database role may only call this function: it cannot read, change or delete a report. */
export function createErrorLog(pool: Queryable): ErrorLog {
  return {
    async record(reports) {
      await pool.query('select quran_grammar_logs.record_errors($1::jsonb)', [
        JSON.stringify(reports),
      ]);
    },
  };
}

export function createErrorLogPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    query_timeout: 10_000,
    application_name: 'quran-grammar-errors',
  });
  pool.on('error', (error) => console.error('Error log pool error:', error.message));
  return pool;
}

/** The valid reports in a request body, cleaned again here because anyone can call the API. */
export function readReports(body: unknown): ErrorReport[] {
  const reports = (body as { reports?: unknown } | null | undefined)?.reports;
  if (!Array.isArray(reports)) return [];
  const { short, message, stack } = errorReportLimits;
  const clean = (text: string | null, limit: number) =>
    text && (cleanErrorText(text, limit) || null);
  return reports
    .slice(0, errorReportLimits.batch)
    .filter(isErrorReport)
    .filter((report) => report.platform !== 'api')
    .map((report) => ({
      id: report.id,
      at: new Date(report.at).toISOString(),
      kind: report.kind,
      platform: report.platform,
      appVersion: clean(report.appVersion, short) ?? 'unknown',
      system: clean(report.system, short) ?? 'unknown',
      device: clean(report.device, short),
      screen: clean(report.screen, short),
      area: clean(report.area, short),
      message: clean(report.message, message) ?? 'Unknown error',
      stack: clean(report.stack, stack),
    }));
}

/** A failure of this API itself. */
export function serverReport(error: unknown, kind: ErrorKind, area: string): ErrorReport {
  return {
    id: randomUUID(),
    at: new Date().toISOString(),
    kind,
    platform: 'api',
    appVersion: version,
    system: `Node.js ${process.version}`,
    device: null,
    screen: null,
    area: cleanErrorText(area, errorReportLimits.short),
    ...describeError(error),
  };
}

/**
 * Records a failure of this API in the background. The log lives in the same Postgres as the study
 * content, so when that is what failed, the report is tried again: after 1, 2, 4 and 8 minutes, then
 * every 10 minutes, for a day.
 */
export function reportOwnFailure(
  errorLog: ErrorLog,
  report: ErrorReport,
  retryMs = 60_000,
  until = Date.now() + 86_400_000,
) {
  errorLog.record([report]).catch(() => {
    if (Date.now() >= until) return;
    const next = Math.min(retryMs * 2, 600_000);
    setTimeout(() => reportOwnFailure(errorLog, report, next, until), retryMs).unref();
  });
}

/**
 * Anyone can send reports, so one sender and all senders together are limited per window. The
 * senders' addresses are held in memory only, and forgotten with the first request after the window.
 */
export function createRateLimit(
  { windowMs, perSender, total }: { windowMs: number; perSender: number; total: number },
  now: () => number = Date.now,
): (sender: string, amount?: number) => boolean {
  let started = now();
  let used = 0;
  const senders = new Map<string, number>();
  return (sender, amount = 1) => {
    if (now() - started >= windowMs) {
      started = now();
      used = 0;
      senders.clear();
    }
    const count = senders.get(sender) ?? 0;
    if (used + amount > total || count + amount > perSender) return false;
    used += amount;
    senders.set(sender, count + amount);
    return true;
  };
}
