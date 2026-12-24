// Keeping the page at an ayah while the text around it is laid out (src/hold-in-place.ts).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// The sources name each other without an extension, as Vite allows.
registerHooks({
  resolve: (name, context, next) => next(/^\.\/[\w-]+$/.test(name) ? `${name}.ts` : name, context),
});

const frames = [];
const listeners = [];
globalThis.window = Object.assign(new EventTarget(), {
  scrollY: 0,
  matchMedia: () => ({ matches: false, addEventListener: () => {} }),
});
globalThis.document = new EventTarget();
globalThis.PointerEvent = globalThis.KeyboardEvent = class extends Event {};
/** What an event comes from, as far as reader-input.ts asks: a part of the divider or not. */
globalThis.Element = class {
  constructor(divider) {
    this.closest = (selector) => (divider && selector === '.split-handle' ? this : null);
  }
};
/** An event that a listener on the window sees with this target. */
const act = (type, divider = false) => {
  const event = new Event(type);
  Object.defineProperty(event, 'target', { value: new Element(divider) });
  window.dispatchEvent(event);
};
globalThis.requestAnimationFrame = (callback) => frames.push(callback);
const { holdInPlace, holdLonger, isPagePut } = await import('../src/hold-in-place.ts');

const frame = () => frames.splice(0).forEach((callback) => callback());
/** Holds the page at 500 and tells how often it was put there and whether that is over. */
function hold() {
  const seen = { times: 0, ended: 0 };
  holdInPlace(
    () => {
      seen.times += 1;
      window.scrollY = 500;
    },
    () => (seen.ended += 1),
  );
  return seen;
}

test('a place is set again in the next frames, whatever moves the page meanwhile', () => {
  const seen = hold();
  assert.equal(seen.times, 1, 'at once');
  // The ayahs above turn out shorter, and the page is cut off.
  window.scrollY = 120;
  assert.equal(isPagePut(), false);
  frame();
  assert.equal(window.scrollY, 500);
  assert.equal(isPagePut(), true);
  for (let count = 0; count < 10; count += 1) frame();
  assert.deepEqual(seen, { times: 5, ended: 1 });
  assert.equal(holdLonger(), false, 'nothing is held any more');
});

test('fonts that arrive on the way prolong it, instead of keeping the place on the way', () => {
  const seen = hold();
  for (let count = 0; count < 4; count += 1) frame();
  assert.deepEqual(seen, { times: 5, ended: 0 });
  window.scrollY = 120;
  assert.equal(holdLonger(), true);
  assert.equal(window.scrollY, 500, 'at once: the browser would show the page elsewhere first');
  for (let count = 0; count < 10; count += 1) frame();
  assert.deepEqual(seen, { times: 11, ended: 1 });
});

test('the reader can move the divider meanwhile', () => {
  const seen = hold();
  act('pointerdown', true);
  frame();
  assert.equal(seen.times, 2);
  act('keydown', true);
  assert.equal(holdLonger(), true);
  act('pointerdown');
  assert.equal(holdLonger(), false);
  frame();
  assert.deepEqual(seen, { times: 3, ended: 1 });
});

test('a new place replaces the one before, and the reader ends it', () => {
  const first = hold();
  const second = hold();
  frame();
  assert.deepEqual(first, { times: 1, ended: 1 });
  assert.equal(second.times, 2);
  act('wheel');
  assert.equal(holdLonger(), false);
  window.scrollY = 700;
  frame();
  assert.deepEqual(second, { times: 2, ended: 1 });
  assert.equal(window.scrollY, 700);
});
