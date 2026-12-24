import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AyahJump } from '../src/screens/ayah-scroll.ts';
import {
  ayahAtOffset,
  ayahLines,
  blockIndexOf,
  flowBlockText,
  flowBlockWords,
  flowWordsAt,
  groupFlowBlocks,
  lineAtPart,
  partAbove,
  unbrokenWord,
} from '../src/screens/mushaf-flow.ts';

test('a word containing a space stays on one line (a word joiner follows the space)', () => {
  const joiner = String.fromCharCode(0x2060);
  // 2:3:3 in the IndoPak text: «وَ يُقِيۡمُوۡنَ».
  assert.equal(unbrokenWord('وَ يُقِيۡمُوۡنَ'), `وَ ${joiner}يُقِيۡمُوۡنَ`);
  assert.equal(unbrokenWord('ذٰلِكَ'), 'ذٰلِكَ');
});

const lesson = (surah) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../packages/core/data/lessons/surah-${surah}.json`, import.meta.url),
      'utf8',
    ),
  );

function chapterBlocks(surah) {
  const { ayahs, words } = lesson(surah);
  const counts = new Map();
  for (const word of words) counts.set(word.ayah, (counts.get(word.ayah) ?? 0) + 1);
  return { ayahs, words, blocks: groupFlowBlocks(ayahs, (number) => counts.get(number) ?? 0) };
}

test('Al-Baqarah is cut into ~180-word blocks of whole ayahs, in order, ending at ayah ends', () => {
  const { ayahs, words, blocks } = chapterBlocks(2);
  assert.equal(ayahs.length, 286);
  assert.deepEqual(
    blocks.flatMap((block) => block.ayahs),
    ayahs.map((ayah) => ayah.number),
    'every ayah once, in order',
  );
  assert.equal(
    blocks.reduce((sum, block) => sum + block.words, 0),
    words.length,
  );
  // Few block boundaries (the only places a line can end early), each block quick to lay out.
  assert.ok(blocks.length >= 25 && blocks.length <= 40, `${blocks.length} blocks`);
  for (const block of blocks.slice(0, -1)) {
    assert.ok(block.words >= flowBlockWords, `${block.key}: ${block.words} words`);
    // A block closes as soon as it reaches the target, so it overshoots by less than one ayah.
    assert.ok(block.words < flowBlockWords + 130, `${block.key}: ${block.words} words`);
  }
  assert.ok(blocks.at(-1).words >= flowBlockWords / 3, 'no tiny tail block');
  assert.equal(new Set(blocks.map((block) => block.key)).size, blocks.length);
  // 2:282 (the longest ayah) is never split.
  assert.ok(blocks.some((block) => block.ayahs.includes(282)));
});

test('a short chapter is one block; a tiny tail is merged into the block before', () => {
  const { blocks } = chapterBlocks(1);
  assert.deepEqual(blocks.map((block) => block.ayahs), [[1, 2, 3, 4, 5, 6, 7]]);
  const ayahs = [1, 2, 3, 4].map((number) => ({ number }));
  const sizes = { 1: 100, 2: 90, 3: 100, 4: 10 };
  assert.deepEqual(
    groupFlowBlocks(ayahs, (number) => sizes[number], 180).map((block) => block.ayahs),
    [[1, 2], [3, 4]],
  );
  const tail = { 1: 100, 2: 90, 3: 50 };
  assert.deepEqual(
    groupFlowBlocks(ayahs.slice(0, 3), (number) => tail[number], 180).map((block) => block.ayahs),
    [[1, 2, 3]],
  );
});

test('enlarged text gets blocks of fewer words, so that a block stays about as tall', () => {
  assert.equal(flowWordsAt(0.85), flowBlockWords);
  assert.equal(flowWordsAt(1), flowBlockWords);
  // Twice the size: twice as many lines, each twice as high. No text is drawn larger than that.
  assert.equal(flowWordsAt(2), flowBlockWords / 4);
  assert.equal(flowWordsAt(1.75 * 1.35), flowBlockWords / 4);
  const { ayahs, words } = lesson(2);
  const counts = new Map();
  for (const word of words) counts.set(word.ayah, (counts.get(word.ayah) ?? 0) + 1);
  const blocks = groupFlowBlocks(ayahs, (number) => counts.get(number), flowWordsAt(2));
  assert.deepEqual(
    blocks.flatMap((block) => block.ayahs),
    ayahs.map((ayah) => ayah.number),
  );
});

test('an ayah maps to its block, and ayah jumps scroll to that block', () => {
  const { blocks } = chapterBlocks(2);
  for (const number of [1, 2, 100, 255, 282, 286]) {
    const block = blocks[blockIndexOf(blocks, number)];
    assert.ok(block.ayahs.includes(number), `ayah ${number}`);
  }
  assert.equal(blockIndexOf(blocks, 999), blocks.length - 1);
  assert.equal(blockIndexOf(blocks, 0), 0);

  const jump = new AyahJump();
  const indexOf = (number) => blockIndexOf(blocks, number);
  jump.request(2, 255);
  const target = blockIndexOf(blocks, 255);
  assert.equal(jump.targetAyah(2), 255);
  assert.equal(jump.targetAyah(3), null);
  // A far jump mounts a slice starting at the ayah's block, which is then the first cell.
  assert.equal(jump.mount(2, blocks.length, indexOf), target);
  assert.equal(jump.sliceIndex(2, blocks.length, target, indexOf), 0);
  assert.equal(jump.sliceIndex(2, blocks.length, target + 1, indexOf), 'remount');
  // Without a mapping the list has one cell per ayah, as before.
  assert.equal(jump.mount(2, 286), 254);
});

test('the running text puts each marker after its last word and records where each ayah starts', () => {
  const words = { 1: ['a', 'bb'], 2: ['ccc'], 3: ['dd', 'e'] };
  const { pieces, starts } = flowBlockText([1, 2, 3], (ayah) => words[ayah], (word) => word, {
    word: () => ' ',
    end: () => '~',
    marker: (ayah) => `#${ayah}`,
  });
  const text = pieces.map((piece) => piece.lead + piece.text).join('');
  assert.equal(text, 'a bb~#1 ccc~#2 dd e~#3');
  assert.deepEqual(
    starts.map((offset) => text.slice(offset, offset + 2)),
    ['a ', 'cc', 'dd'],
  );
  assert.deepEqual(
    pieces.filter((piece) => piece.kind === 'end').map((piece) => piece.lead),
    ['~', '~', '~'],
    'the marker is glued to the last word by the non-breaking end gap',
  );

  // Lines as onTextLayout reports them: ayah 2 starts part-way along the first line, ayah 3
  // part-way along the second.
  const lines = [
    { text: 'a bb~#1 cc', y: 0, height: 40 },
    { text: 'c~#2 dd e~#3', y: 40, height: 40 },
  ];
  const placed = ayahLines(lines, starts);
  assert.deepEqual(
    placed.map((line) => [line.top, line.bottom]),
    [
      [0, 40],
      [0, 40],
      [40, 80],
    ],
  );
  assert.deepEqual(
    ayahLines([], starts).map((line) => line.top),
    [0, 0, 0],
  );
  // The current ayah is the first one that starts in the top line: ayah 1 at the chapter top (ayah 2
  // starts later on that line), ayah 3 on the second line, although ayah 2 ends there.
  assert.equal(ayahAtOffset([1, 2, 3], placed, 10), 1);
  assert.equal(ayahAtOffset([1, 2, 3], placed, 45), 3);
  assert.equal(ayahAtOffset([1, 2, 3], placed, 85), 3);
  assert.equal(ayahAtOffset([1, 2, 3], undefined, 45), 1);
  // Lines in which no ayah starts belong to the last one before them.
  const long = [
    { top: 0, bottom: 40 },
    { top: 0, bottom: 40 },
    { top: 120, bottom: 160 },
  ];
  assert.deepEqual(
    [10, 45, 100, 125].map((y) => ayahAtOffset([1, 2, 3], long, y)),
    [1, 2, 2, 3],
  );
});

test('in continuous text each visit opens at the same ayah', () => {
  // A jump puts the line in which the ayah starts at the top, and the next visit jumps to the ayah
  // that is current there. That was the one before it, so each visit opened one ayah further back.
  const starts = [0, 0, 40, 40, 40, 120].map((top) => ({ top, bottom: top + 40 }));
  const ayahs = [1, 2, 3, 4, 5, 6];
  const current = (jumpedTo) => ayahAtOffset(ayahs, starts, starts[jumpedTo - 1].top + 10);
  assert.deepEqual(ayahs.map(current), [1, 1, 3, 3, 3, 6]);
  for (const ayah of ayahs) assert.equal(current(current(ayah)), current(ayah));
});

test('a reader inside a long ayah finds the same part of it again after other line breaks', () => {
  // Ayah 2 runs from line 1 to line 9, where ayah 3 starts; on the turned phone from 0 to 4.
  const upright = [0, 40, 360].map((top) => ({ top, bottom: top + 40 }));
  const turned = [0, 0, 160].map((top) => ({ top, bottom: top + 40 }));
  // While the line it starts in is there, that line is the place.
  assert.equal(partAbove(upright, 1, 400, 70), 0);
  assert.equal(lineAtPart(turned, 1, 200, 0), 0);
  const part = partAbove(upright, 1, 400, 200);
  assert.equal(part, 0.5);
  assert.equal(lineAtPart(turned, 1, 200, part), 80);
  // And back again, to the same line.
  assert.equal(lineAtPart(upright, 1, 400, partAbove(turned, 1, 200, 80)), 200);
  // The last ayah ends with its block; without a layout there is nothing to go by.
  assert.equal(partAbove(upright, 2, 480, 420), 0.5);
  assert.equal(partAbove([], 0, 0, 50), 0);
  assert.equal(lineAtPart([], 0, 0, 0.5), 0);
});
