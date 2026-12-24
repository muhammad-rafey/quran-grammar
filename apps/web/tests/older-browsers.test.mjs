import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// The build translates new syntax for the browsers in vite.config.ts, but not regular expressions:
// one that a browser does not know throws when it is used.
test('no regular expression looks behind: Safari can do that since 16.4 only', () => {
  for (const folder of ['../src/', '../../../packages/core/src/']) {
    const root = new URL(folder, import.meta.url);
    for (const name of readdirSync(root, { recursive: true }))
      if (/\.tsx?$/.test(name) && !name.endsWith('.test.ts'))
        assert.doesNotMatch(readFileSync(new URL(name, root), 'utf8'), /\(\?<[=!]/, name);
  }
});
