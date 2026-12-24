import type { ContentRepository } from '@quran-grammar/core';
import { createApp, type ContentSource } from './app';
import { createErrorLog, createErrorLogPool, reportOwnFailure, serverReport } from './error-log';
import { openReviewStore, type ReviewStore } from './reviews';

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '0.0.0.0';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
const allowedOrigins =
  process.env.ALLOWED_ORIGINS === undefined
    ? undefined
    : process.env.ALLOWED_ORIGINS.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
for (const origin of allowedOrigins ?? []) {
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
    throw new Error('ALLOWED_ORIGINS must contain comma-separated HTTP(S) origins without paths.');
  }
}
/** Error reports are stored only while ERROR_LOG_DATABASE_URL is set (see README.md). */
const errorLogUrl = process.env.ERROR_LOG_DATABASE_URL?.trim();
const errorLog = errorLogUrl ? createErrorLog(createErrorLogPool(errorLogUrl)) : undefined;
if (errorLog) {
  // Every new report deletes the old ones; this does it when none arrive.
  const deleteOld = () =>
    void errorLog
      .record([])
      .catch((error: Error) => console.error('Old error reports not deleted:', error.message));
  deleteOld();
  setInterval(deleteOld, 86_400_000).unref();
}

/** An uncaught error still ends the process, as Node does by default, but is recorded first. */
process.on('uncaughtException', (error, origin) => {
  console.error(`API stopped (${origin}):`, error);
  const exit = () => process.exit(1);
  if (!errorLog) return exit();
  setTimeout(exit, 3_000);
  errorLog.record([serverReport(error, 'crash', origin)]).then(exit, exit);
});

let source: ContentSource = 'bundled';

async function loadBundled(): Promise<ContentRepository> {
  const { getBundledRepository } = await import('@quran-grammar/core/content');
  const repository = getBundledRepository();
  source = 'bundled';
  console.log('Content source: bundled');
  return repository;
}

/**
 * DATABASE_URL set: read the Supabase Postgres copy (schema quran_grammar) through a read-only
 * role. If it is unreachable or not a schema-v3 copy, or a read fails later, serve the bundled
 * lessons instead (the same content) until the next start; /api/health then says `bundled`.
 */
async function chooseRepository(): Promise<ContentRepository> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return loadBundled();
  const {
    checkPostgresContent,
    createPostgresPool,
    createPostgresRepository,
    withBundledFallback,
  } = await import('./postgres-repository');
  const pool = createPostgresPool(url);
  const leavePostgres = (error: unknown, area: string) => {
    console.error(
      'Postgres content unavailable; serving bundled content:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    if (errorLog) reportOwnFailure(errorLog, serverReport(error, 'handled', area));
    pool.end().catch(() => undefined);
  };
  try {
    const version = await checkPostgresContent(pool);
    console.log(
      `Content source: postgres (sha256 ${version.content_sha256.slice(0, 12)}, commit ${version.source_commit.slice(0, 12)}, synced ${version.synced_at})`,
    );
  } catch (error) {
    leavePostgres(error, 'startup');
    return loadBundled();
  }
  source = 'postgres';
  return withBundledFallback(
    (signal) => createPostgresRepository(pool, signal),
    loadBundled,
    (error) => leavePostgres(error, 'content database'),
  );
}

/** Temporary scholar review marks: on only while REVIEWS_FILE is set. */
async function openReviews(): Promise<ReviewStore | undefined> {
  const path = process.env.REVIEWS_FILE?.trim();
  if (!path) return undefined;
  try {
    return await openReviewStore(path);
  } catch (error) {
    // Study must keep working when the review file cannot be opened.
    console.error(
      'Lesson reviews are off; REVIEWS_FILE cannot be opened:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    return undefined;
  }
}

const reviews = await openReviews();
const app = createApp({
  repository: await chooseRepository(),
  source: () => source,
  allowedOrigins,
  webDist: process.env.WEB_DIST,
  reviews,
  errorLog,
});
// Express also calls this when listening fails; the handler below reports that.
const server = app.listen(port, host, (error) => {
  if (!error) console.log(`Quran Grammar API listening on http://${host}:${port}`);
});
server.on('error', (error) => {
  console.error('API server failed:', error.message);
  process.exitCode = 1;
});

function stop() {
  server.close((error) => {
    if (error) console.error('Shutdown error:', error.message);
    process.exit(error ? 1 : 0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
