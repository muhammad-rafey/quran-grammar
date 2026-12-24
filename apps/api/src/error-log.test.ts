import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { formatCount, getLegalPage, type ErrorReport } from '@quran-grammar/core';
import { getBundledRepository } from '@quran-grammar/core/content';
import { createApp } from './app';
import { ERROR_LOG_DAYS, postgresErrorLogSql } from './db/error-log-sql';
import {
  createErrorLog,
  createRateLimit,
  reportOwnFailure,
  serverReport,
  type ErrorLog,
} from './error-log';

const repository = getBundledRepository();
const report = (change: Record<string, unknown> = {}) => ({
  id: '3f2504e0-4f89-41d3-8a0c-0305e82c3301',
  at: '2026-12-23T10:00:00.000Z',
  kind: 'crash',
  platform: 'android',
  appVersion: '1.0.0',
  system: 'Android 15',
  device: 'Pixel 8',
  screen: '/word/2:255:1',
  area: null,
  message: 'TypeError: x is not a function',
  stack: 'at Word (index.android.bundle:1:2)',
  ...change,
});

/** An error log in memory; `fail` makes the store unavailable. */
function memoryLog() {
  const stored: ErrorReport[] = [];
  const log: ErrorLog & { stored: ErrorReport[]; fail: boolean } = {
    stored,
    fail: false,
    async record(reports) {
      if (log.fail) throw new Error('connect ECONNREFUSED');
      stored.push(...reports);
    },
  };
  return log;
}

async function serve(context: TestContext, options: Partial<Parameters<typeof createApp>[0]>) {
  const server = createApp({ repository, ...options }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/api/v1/errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { base, post };
}

test('error reports are stored with only the known fields', async (context) => {
  const errorLog = memoryLog();
  const { post } = await serve(context, { errorLog });
  const response = await post({
    reports: [report({ email: 'reader@example.com', ip: '1.2.3.4' })],
  });
  assert.equal(response.status, 204);
  assert.deepEqual(errorLog.stored, [report()]);
});

test('invalid reports are skipped, and a request without a valid one is refused', async (context) => {
  const errorLog = memoryLog();
  const { post } = await serve(context, { errorLog });
  const mixed = await post({ reports: [report({ kind: 'nonsense' }), report(), 'x', null] });
  assert.equal(mixed.status, 204);
  assert.equal(errorLog.stored.length, 1);
  // Only the API itself writes "api" reports.
  for (const body of [{}, [], { reports: [] }, { reports: [report({ platform: 'api' })] }, 'null'])
    assert.equal((await post(body)).status, 400, JSON.stringify(body));
  assert.equal((await post('{not json')).status, 400);
  assert.equal((await post({ reports: [report({ stack: 'x'.repeat(400_000) })] })).status, 413);
  assert.equal(errorLog.stored.length, 1);
});

test('characters Postgres cannot store and account names are removed again on arrival', async (context) => {
  const errorLog = memoryLog();
  const { post } = await serve(context, { errorLog });
  await post({
    reports: [report({ message: 'a\u0000b \ud83d', stack: 'at /Users/someone/app.js:1' })],
  });
  assert.equal(errorLog.stored[0]!.message, 'ab \ufffd');
  assert.equal(errorLog.stored[0]!.stack, 'at /Users/…/app.js:1');
});

test('the sender is told to retry when the log is unavailable, and study keeps working', async (context) => {
  const errorLog = memoryLog();
  errorLog.fail = true;
  const { base, post } = await serve(context, { errorLog });
  const errors = context.mock.method(console, 'error', () => undefined);
  assert.equal((await post({ reports: [report()] })).status, 503);
  assert.equal(errors.mock.callCount(), 1);
  assert.equal((await fetch(`${base}/api/v1/surahs/1`)).status, 200);
  // Without a configured log the route does not exist.
  const without = await serve(context, {});
  assert.equal((await without.post({ reports: [report()] })).status, 404);
});

test('one sender cannot flood the log', async (context) => {
  const { post } = await serve(context, { errorLog: memoryLog() });
  const send = (sender: string) => post({ reports: [report()] }, { 'X-Forwarded-For': sender });
  for (let index = 0; index < 20; index += 1) assert.equal((await send('203.0.113.7')).status, 204);
  const refused = await send('203.0.113.7');
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '600');
  assert.equal((await send('203.0.113.8')).status, 204, 'other readers are not affected');
  // Large requests are counted by their reports, so that a flood cannot replace all real ones.
  const reports = Array.from({ length: 20 }, () => report());
  const statuses: number[] = [];
  for (let index = 0; index < 4; index += 1)
    statuses.push((await post({ reports }, { 'X-Forwarded-For': '203.0.113.9' })).status);
  assert.deepEqual(statuses, [204, 204, 204, 429]);
});

test('the rate limit resets with each window and also limits everyone together', () => {
  let time = 0;
  const allowed = createRateLimit({ windowMs: 1000, perSender: 2, total: 3 }, () => time);
  const ask = (senders: string[]) => senders.map((sender) => allowed(sender));
  assert.deepEqual(ask(['a', 'a', 'a', 'b', 'c']), [true, true, false, true, false]);
  time = 1000;
  assert.deepEqual(ask(['a', 'c']), [true, true]);
  time = 2000;
  assert.deepEqual([allowed('a', 3), allowed('a', 2), allowed('b', 2)], [false, true, false]);
});

test('a failing API request is logged by route, without the address or search text', async (context) => {
  const errorLog = memoryLog();
  const broken = {
    ...repository,
    getStudy: () => Promise.reject(new Error('relation does not exist')),
  };
  const { base } = await serve(context, { repository: broken, errorLog });
  context.mock.method(console, 'error', () => undefined);
  const response = await fetch(`${base}/api/v1/search?q=private-text`);
  assert.equal(response.status, 500);
  const [entry] = errorLog.stored;
  assert.deepEqual(
    [entry?.platform, entry?.kind, entry?.area, entry?.message],
    ['api', 'error', 'GET /api/v1/search', 'Error: relation does not exist'],
  );
  assert.ok(!JSON.stringify(errorLog.stored).includes('private-text'));
  // The same failure on every request is one report; another route is another problem.
  for (let index = 0; index < 5; index += 1) await fetch(`${base}/api/v1/search?q=again`);
  assert.equal(errorLog.stored.length, 1);
  await fetch(`${base}/api/v1/surahs/1`);
  assert.deepEqual(
    errorLog.stored.map((stored) => stored.area),
    ['GET /api/v1/search', 'GET /api/v1/surahs/:surahId'],
  );
});

test('a failure while the log itself is unavailable is recorded once it is back', async () => {
  const errorLog = memoryLog();
  errorLog.fail = true;
  reportOwnFailure(errorLog, report() as ErrorReport, 20);
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.equal(errorLog.stored.length, 0);
  errorLog.fail = false;
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.deepEqual(errorLog.stored, [report()]);
  assert.match(serverReport(new Error('x'), 'handled', 'startup').appVersion, /^\d+\.\d+\.\d+$/);
});

test('reports reach Postgres as one parameter of the only function the role may call', async () => {
  const queries: { sql: string; params: unknown[] }[] = [];
  const log = createErrorLog({
    async query(sql, params) {
      queries.push({ sql, params });
      return { rows: [] };
    },
  });
  await log.record([report({ message: "'; drop table errors; --" }) as ErrorReport]);
  assert.equal(queries.length, 1);
  assert.equal(queries[0]!.sql, 'select quran_grammar_logs.record_errors($1::jsonb)');
  assert.equal(JSON.parse(String(queries[0]!.params[0]))[0].message, "'; drop table errors; --");
  const sql = postgresErrorLogSql();
  assert.deepEqual(
    sql.match(/^grant .*$/gm),
    [
      'grant usage on schema quran_grammar_logs to quran_grammar_logger;',
      'grant execute on function quran_grammar_logs.record_errors(jsonb) to quran_grammar_logger;',
    ],
    'the role gets no table privileges',
  );
  // Without pg_temp at the end, the role could make the function run code of its own as the owner.
  assert.match(sql, /security definer set search_path = pg_catalog, pg_temp as/);
  assert.ok(!sql.includes('quran_grammar.'), 'the study content schema is not touched');
});

test('the privacy policy promises exactly how long reports are kept', () => {
  assert.ok(postgresErrorLogSql().includes(`interval '${ERROR_LOG_DAYS} days'`));
  for (const language of ['en', 'ur'] as const) {
    const text = getLegalPage('privacy', language)
      .sections.map((section) => section.text)
      .join(' ');
    const days = `${formatCount(ERROR_LOG_DAYS, language)} ${language === 'ur' ? 'دن' : 'days'}`;
    assert.equal(text.split(days).length - 1, 2, `${language}: ${days}`);
  }
});
