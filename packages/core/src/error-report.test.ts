import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanErrorText,
  createErrorReporter,
  describeError,
  errorReportLimits,
  isErrorReport,
  type ErrorReport,
} from './error-report';

/** A reporter over in-memory storage; `answer` decides what each send returns. */
function setup(answer: () => number | Promise<number> = () => 204, saved: string | null = null) {
  const storage = { value: saved };
  const sent: ErrorReport[][] = [];
  const reporter = createErrorReporter({
    platform: 'android',
    appVersion: '1.0.0',
    system: 'Android 15',
    device: 'Pixel 8',
    load: () => storage.value,
    save: (value) => {
      storage.value = value;
    },
    post: async (body) => {
      const status = await answer();
      sent.push((JSON.parse(body) as { reports: ErrorReport[] }).reports);
      return status;
    },
  });
  return {
    reporter,
    storage,
    sent,
    unsent: () => JSON.parse(storage.value ?? '[]') as ErrorReport[],
  };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a report is valid, sent once and then forgotten', async () => {
  const { reporter, sent, unsent } = setup();
  reporter.setScreen('/word/2:255:1');
  reporter.report(new TypeError('x is not a function'), 'screen', { area: 'word' });
  await settle();
  assert.equal(sent.length, 1);
  const [report] = sent[0]!;
  assert.ok(isErrorReport(report));
  assert.equal(report.message, 'TypeError: x is not a function');
  assert.deepEqual(
    [report.kind, report.platform, report.screen, report.area, report.device],
    ['screen', 'android', '/word/2:255:1', 'word', 'Pixel 8'],
  );
  assert.ok(report.stack?.includes('error-report.test'));
  assert.deepEqual(unsent(), []);
});

test('reports wait on the device while offline and are sent by a later launch', async () => {
  const offline = setup(() => Promise.reject(new Error('Network request failed')));
  offline.reporter.report(new Error('first'), 'crash');
  offline.reporter.report(new Error('second'), 'handled', { area: 'study' });
  await settle();
  assert.deepEqual(
    offline.unsent().map((report) => report.message),
    ['Error: first', 'Error: second'],
  );
  // The next launch has nothing new to report, only the saved ones to send.
  const next = setup(() => 204, offline.storage.value);
  await next.reporter.flush();
  assert.deepEqual(
    next.sent.flat().map((report) => report.id),
    offline.unsent().map((report) => report.id),
  );
  assert.deepEqual(next.unsent(), []);
});

test('a report is saved before anything is sent, because a crash can follow at once', () => {
  const { reporter, unsent } = setup(() => new Promise(() => undefined));
  reporter.report(new Error('fatal'), 'crash');
  assert.equal(unsent()[0]?.message, 'Error: fatal');
});

test('busy or unavailable servers are tried again; refused reports are dropped', async () => {
  for (const [status, left] of [
    [429, 1],
    [503, 1],
    [404, 1],
    [400, 0],
    [413, 0],
  ] as const) {
    const { reporter, unsent, sent } = setup(() => status);
    reporter.report(new Error('x'), 'error');
    await settle();
    assert.equal(sent.length, 1, `${status}: one attempt`);
    assert.equal(unsent().length, left, `${status}`);
  }
});

test('a report added while another is being sent is sent afterwards', async () => {
  let release = () => {};
  const first = new Promise<number>((resolve) => {
    release = () => resolve(204);
  });
  let calls = 0;
  const { reporter, sent, unsent } = setup(() => (calls++ === 0 ? first : 204));
  reporter.report(new Error('one'), 'error');
  reporter.report(new Error('two'), 'error');
  release();
  await settle();
  assert.deepEqual(
    sent.map((reports) => reports.map((report) => report.message)),
    [['Error: one'], ['Error: two']],
  );
  assert.deepEqual(unsent(), []);
});

test('one repeating fault is recorded once per screen and a session cannot flood the log', async () => {
  const { reporter, unsent } = setup(() => 503);
  for (let index = 0; index < 5; index += 1)
    reporter.report(new Error('same'), 'handled', { area: 'study' });
  assert.equal(unsent().length, 1);
  reporter.setScreen('/topic/haal');
  reporter.report(new Error('same'), 'handled', { area: 'study' });
  assert.equal(unsent().length, 2, 'the same fault on another screen is news');
  for (let index = 0; index < 100; index += 1) reporter.report(new Error(`n${index}`), 'error');
  assert.equal(unsent().length, errorReportLimits.batch);
  reporter.report(new Error('the last one'), 'crash');
  assert.equal(unsent().at(-1)!.message, 'Error: the last one', 'a crash is always recorded');
});

test('a report can describe an earlier moment, e.g. an app that closed by itself', () => {
  const { reporter, unsent } = setup(() => 503);
  reporter.setScreen('/');
  const at = '2026-12-23T09:00:00.000Z';
  reporter.report(new Error('closed'), 'closed', { screen: '/topic/haal', at });
  assert.deepEqual([unsent()[0]!.screen, unsent()[0]!.at], ['/topic/haal', at]);
});

test('broken storage or odd saved data never throws', async () => {
  const reporter = createErrorReporter({
    platform: 'web',
    appVersion: '',
    system: '',
    load: () => {
      throw new Error('no storage');
    },
    save: () => {
      throw new Error('no storage');
    },
    post: async () => 204,
  });
  reporter.report(new Error('x'), 'error');
  await reporter.flush();
  // Storage that ignores writes must not make the reporter send the same report forever.
  let sends = 0;
  const stuck = setup(() => 503);
  stuck.reporter.report(new Error('x'), 'error');
  await settle();
  const frozen = createErrorReporter({
    platform: 'web',
    appVersion: '1',
    system: 'x',
    load: () => stuck.storage.value,
    save: () => undefined,
    post: async () => {
      sends += 1;
      return 204;
    },
  });
  await frozen.flush();
  assert.ok(sends <= 3, `${sends} sends`);
  for (const saved of ['not json', '{}', '[1, null, {"id":"x"}]']) {
    const { reporter: other, sent } = setup(() => 204, saved);
    await other.flush();
    assert.deepEqual(sent, []);
  }
});

test('storage that is full or blocked does not stop a report', async () => {
  let online = false;
  const sent: string[] = [];
  const refuse = () => {
    throw new Error('QuotaExceededError');
  };
  const reporter = createErrorReporter({
    platform: 'web',
    appVersion: '1',
    system: 'Firefox',
    load: refuse,
    save: refuse,
    post: async (body) => {
      if (!online) throw new Error('Failed to fetch');
      const { reports } = JSON.parse(body) as { reports: ErrorReport[] };
      sent.push(...reports.map((report) => report.message));
      return 204;
    },
  });
  reporter.report('first', 'error');
  await settle();
  assert.deepEqual(sent, []);
  online = true;
  reporter.report('second', 'error');
  await settle();
  assert.deepEqual(sent, ['first', 'second'], 'both, and each of them once');
  await reporter.flush();
  assert.equal(sent.length, 2);
});

test('texts that are too long are cut, so the report still arrives', async () => {
  const { reporter, sent } = setup();
  const long = 'x'.repeat(errorReportLimits.short * 3);
  reporter.report('from a long address', 'error', { screen: `/#${long}`, area: long });
  await settle();
  const [report] = sent[0]!;
  assert.ok(isErrorReport(report));
  assert.equal(report.screen!.length, errorReportLimits.short);
});

test('anything can be thrown, and causes are kept', () => {
  assert.deepEqual(describeError('plain text'), { message: 'plain text', stack: null });
  assert.equal(describeError(undefined).message, 'undefined');
  assert.equal(describeError({ code: 7 }).message, '{"code":7}');
  assert.equal(describeError('').message, 'Unknown error');
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.equal(describeError(circular).message, 'A value that is not an error was thrown');
  const error = new Error('outer', { cause: new RangeError('inner') });
  assert.match(describeError(error).stack!, /Error: outer[\s\S]*Caused by RangeError: inner/);
});

test('account names, installation ids and unstorable characters are removed', () => {
  const path =
    'Error at /Users/someone/Library/3F2504E0-4F89-11D3-9A0C-0305E82C3301/index.bundle:1:2';
  assert.equal(cleanErrorText(path, 500), 'Error at /Users/…/Library/…/index.bundle:1:2');
  assert.equal(cleanErrorText('a\u0000b', 10), 'ab');
  assert.equal(cleanErrorText('ab😀', 3), 'ab\ufffd', 'a cut never leaves half a character');
  assert.equal(cleanErrorText('آیت 😀', 20), 'آیت 😀');
  assert.equal(cleanErrorText('\ude00a\ud83d😀\ud83d', 20), '\ufffda\ufffd😀\ufffd');
  assert.equal(cleanErrorText('x'.repeat(900), 500).length, 500);
});

test('reports from outside are checked field by field', () => {
  const valid: ErrorReport = {
    id: '3f2504e0-4f89-41d3-8a0c-0305e82c3301',
    at: '2026-12-23T10:00:00.000Z',
    kind: 'error',
    platform: 'web',
    appVersion: '1',
    system: 'Firefox',
    device: null,
    screen: null,
    area: null,
    message: 'x',
    stack: null,
  };
  assert.ok(isErrorReport(valid));
  const bad: Record<string, unknown>[] = [
    { id: 'x' },
    { id: `${valid.id}'; drop table errors; --` },
    { at: 'yesterday' },
    { at: '2026-13-01T00:00:00.000Z' },
    // JavaScript knows these years, Postgres does not.
    { at: '+010000-01-01T00:00:00Z' },
    { at: '-000001-01-01T00:00:00Z' },
    { at: '0000-01-01T00:00:00.000Z' },
    { kind: 'other' },
    { platform: 'windows' },
    { message: '' },
    { message: 'x'.repeat(errorReportLimits.message + 1) },
    { stack: 'x'.repeat(errorReportLimits.stack + 1) },
    { screen: 5 },
    { device: undefined },
  ];
  for (const change of bad)
    assert.equal(
      isErrorReport({ ...valid, ...change }),
      false,
      JSON.stringify(change).slice(0, 60),
    );
  for (const value of [null, undefined, 'x', []]) assert.equal(isErrorReport(value), false);
});
