import assert from 'node:assert/strict';
import test from 'node:test';
import { raisedEdge } from '../src/theme/raised-edge.ts';

/** The room a button takes up on the page: its box, at least minHeight tall, and its top margin. */
const outerHeight = (style, content) =>
  Math.max(style.minHeight, content + style.borderBottomWidth) + style.marginTop;

test('a press never changes the room a button takes up', () => {
  for (const [depth, options] of [
    [4, undefined],
    [3, { minHeight: 48 }],
    [4, { minHeight: 46 }],
    [4, { minHeight: 60, rest: 2 }],
  ])
    for (let content = 20; content <= 80; content += 1)
      assert.equal(
        outerHeight(raisedEdge(true, depth, options), content),
        outerHeight(raisedEdge(false, depth, options), content),
        `depth ${depth}, ${JSON.stringify(options)}, content ${content}`,
      );
});
