// The download limit (src/fetch-json.ts): slow is fine, silence is not.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { fetchJson } from '../src/fetch-json.ts';

const limit = 250;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Serves one request with `answer` and closes with the test. */
async function serve(context, answer) {
  const server = createServer(answer).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${server.address().port}`;
}

/** Milliseconds until a request fails, and why. */
async function failure(request) {
  const start = performance.now();
  const error = await request().then(
    () => assert.fail('it should have failed'),
    (reason) => reason,
  );
  return { error, after: performance.now() - start };
}

test('a download may take much longer than the limit while data keeps arriving', async (context) => {
  const url = await serve(context, async (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    for (const part of ['{"words"', ':["قُلْ",', '"هُوَ",', '"ٱللَّهُ",', '"أَحَدٌ"', ']', '}']) {
      response.write(part);
      await pause(limit / 2.5);
    }
    response.end();
  });
  const start = performance.now();
  const controller = new AbortController();
  assert.deepEqual(await fetchJson(url, controller, limit), {
    words: ['قُلْ', 'هُوَ', 'ٱللَّهُ', 'أَحَدٌ'],
  });
  assert.ok(performance.now() - start > limit * 2);
  await pause(limit * 1.5);
  assert.equal(controller.signal.aborted, false, 'no timer is left behind');
});

test('it gives up when no answer comes, and when a download stops', async (context) => {
  const silent = await serve(context, () => {});
  const stalled = await serve(context, (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.write('{"words":[');
  });
  for (const url of [silent, stalled]) {
    const { error, after } = await failure(() => fetchJson(url, new AbortController(), limit));
    assert.equal(error.name, 'AbortError');
    assert.ok(after >= limit * 0.9 && after < limit * 6, `gave up after ${after} ms`);
  }
});

test('failures say whether asking again can help', async (context) => {
  const answer = (status, body = '{}') =>
    serve(context, (_request, response) => response.writeHead(status).end(body));
  const failed = async (url) =>
    (await failure(() => fetchJson(url, new AbortController(), limit))).error;
  assert.equal((await failed(await answer(404))).final, true);
  assert.equal((await failed(await answer(503))).final, false);
  assert.equal((await failed(await answer(200, '{"cut'))).final, false);
});
