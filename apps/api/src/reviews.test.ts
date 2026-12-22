import assert from 'node:assert/strict';
import { once } from 'node:events';
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { getBundledRepository } from '@quran-grammar/core/content';
import { createApp } from './app';
import { openReviewStore, type ReviewStore } from './reviews';

const repository = getBundledRepository();

async function reviewsFile(context: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'quran-grammar-reviews-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, 'nested', 'reviews.jsonl');
}

async function serve(context: TestContext, reviews?: ReviewStore) {
  const server = createApp({ repository, reviews }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/api/v1/reviews`;
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { url, post };
}

test('review marks are saved with the name and survive a restart', async (context) => {
  const path = await reviewsFile(context);
  const { url, post } = await serve(context, await openReviewStore(path));
  assert.deepEqual(await (await fetch(url)).json(), { enabled: true, reviews: [] });

  const marked = await post({ topicId: 'haal', reviewer: '  مفتی   احمد ', reviewed: true });
  assert.equal(marked.status, 200);
  assert.equal((await marked.json()).reviews[0].reviewer, 'مفتی احمد');
  // A second scholar on the same lesson does not replace the first name.
  await post({ topicId: 'haal', reviewer: 'Second', reviewed: true });
  await post({ topicId: 'preposition', reviewer: 'Second', reviewed: true });
  await post({ topicId: 'preposition', reviewer: 'Second', reviewed: false });

  const listed = await fetch(url);
  assert.equal(listed.headers.get('cache-control'), 'no-store');
  const { reviews } = await listed.json();
  assert.deepEqual(
    reviews.map((entry: { topicId: string; reviewer: string }) => [entry.topicId, entry.reviewer]),
    [['haal', 'مفتی احمد']],
  );
  assert.deepEqual((await openReviewStore(path)).list(), reviews);
  // Unticking keeps the history.
  assert.equal((await readFile(path, 'utf8')).trim().split('\n').length, 3);
});

test('a line cut short by a crash does not lose other marks', async (context) => {
  const path = await reviewsFile(context);
  await (await openReviewStore(path)).set('haal', 'A', true);
  await appendFile(path, '{"topicId":"prep');
  await (await openReviewStore(path)).set('preposition', 'B', true);
  const topics = (await openReviewStore(path)).list().map((entry) => entry.topicId);
  assert.deepEqual(topics, ['haal', 'preposition']);
});

test('a full reviews file refuses new marks', async (context) => {
  const store = await openReviewStore(await reviewsFile(context), 1);
  await store.set('haal', 'A', true);
  await assert.rejects(store.set('preposition', 'A', true));
  assert.equal(store.list().length, 1);
});

test('invalid review requests are rejected', async (context) => {
  const { post } = await serve(context, await openReviewStore(await reviewsFile(context)));
  const valid = { topicId: 'haal', reviewer: 'A', reviewed: true };
  for (const body of [
    { ...valid, reviewer: '   ' },
    { ...valid, reviewer: 'x'.repeat(81) },
    { ...valid, reviewed: 'yes' },
    { ...valid, topicId: '../haal' },
    [],
    '{broken',
  ])
    assert.equal((await post(body)).status, 400);
  assert.equal((await post({ ...valid, reviewer: 'x'.repeat(5000) })).status, 413);
  assert.equal((await post(valid, { 'Content-Type': 'text/plain' })).status, 400);
  assert.equal((await post({ ...valid, topicId: 'no-such-topic' })).status, 404);
  assert.equal((await post(valid, { Origin: 'https://other.example' })).status, 403);
});

test('without a store the review is off', async (context) => {
  const { url, post } = await serve(context);
  assert.deepEqual(await (await fetch(url)).json(), { enabled: false, reviews: [] });
  assert.equal((await post({ topicId: 'haal', reviewer: 'A', reviewed: true })).status, 404);
});
