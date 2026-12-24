import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getUiStrings } from '../../../packages/core/src/interface.ts';

// index.html has its own copy of a few interface texts: it shows them before the app is there.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const loading = html.slice(html.indexOf('class="start-loading"'));
const failure = html.slice(html.indexOf('class="start-failure"'));

for (const language of ['en', 'ur'])
  test(`the start page speaks like the app (${language})`, () => {
    const ui = getUiStrings(language);
    for (const [place, text] of [
      [loading.slice(0, loading.indexOf('</div>\n            <div')), ui.loading],
      [failure, ui.loadError],
      [failure, ui.connectionHint],
      [failure, ui.retry],
    ])
      assert.ok(place.includes(`lang="${language}">${text}</`), text);
  });
