# Quran Grammar · iOS and Android

## Current edition

The native app bundles the whole Quran, all 114 Surahs, in its SQLite content database (see
below). The APK command synchronizes app config and icons before compiling. Earlier native
verification records below describe their original snapshots.

### Al-Hajj and Al-Waqi‘ah verification on 2026-11-15

In Expo Go 57 on the `repro36` Android 36 emulator, with the bundled registry:
Surah catalog → Al-Hajj; Juz catalog → Juz 17 (opens pre-expanded on Al-Hajj) and
Juz 27 → Al-Waqi‘ah with the "Juz 27 · Partial preview" label; word deep links
22:1:1 (3 / 1274) and 56:2:2 (5 / 379) with roots and paradigms; Study, Grammar and
Settings for both Surahs. The iOS simulator (iPhone 17 Pro, iOS 26.5) rendered the
56:2:2 word screen. Three native defects found during this pass were fixed:

- Tapping an icon (inactive dock tabs, Filter, sheet Close) did nothing on Android:
  the Expo UI Compose host consumed the touch despite `pointerEvents="none"`.
  `AppIcon` now wraps the host in a React Native `View` that ignores touches.
- The catalog list stopped about 350 px short of the full-height sheet and cut its
  last visible row. It now fills the size the native sheet reports and clears the
  bottom inset.
- A word-type label could lose its last word on Android (56:2:2 showed
  `حرفِ جر + اسم +`). Labels now stretch to the token width, with tokens capped at
  208 dp; the widest Arabic word in the registry measures about 125 dp.

The Grammar view now indexes words once per chapter instead of scanning the whole
lesson for every ayah and phrase word. Expo Go's floating developer button covers
the Filter button in development builds only.


A native Expo SDK 57 app. The React Native screens share TypeScript types, interface
strings, search and validation with the light `@quran-grammar/core` entry and read content
from the bundled SQLite database; they are not a WebView of the website. Expo Router provides the native navigation stack and dismissible
word detail screen. Expo UI supplies the native translation switch. Rules use an accessible React
Native disclosure: the SwiftUI disclosure body did not render reliably in the
SDK 57 Expo Go client during simulator testing.

## Run

From the repository root, use Node.js 24 and install the workspace dependencies with `npm ci`.
Then start the app:

```sh
npm run start --workspace=@quran-grammar/mobile
```

Open it using an SDK 57 compatible Expo Go client, or use the `ios` / `android`
scripts to open an available simulator/emulator. No EAS account is needed for
local development.

## Error reports

Crashes, unhandled errors, and content, fonts or settings that could not be loaded or saved are
reported to `POST /api/v1/errors` of the API (`src/state/error-reports.ts`); without a connection
the reports wait on the device. The fields and what
is left out of them are described in `packages/core/src/error-report.ts`, the storage in the
[API README](../api/README.md). `EXPO_PUBLIC_API_URL` sends them to another server while testing.

A screen that cannot be drawn is replaced by `src/components/error-screen.tsx`, with a way out of
it. When the app ends twice in a row while it is in use, it opens at Al-Fatihah instead of the saved
ayah, in case that ayah is the reason (`keepsEnding`); a forced stop counts as well.

## Local native module

`modules/text-drawing` (iOS only) corrects two faults in how iOS draws the text of React Native.
It puts the parts of Nastaliq letters where the font wants them (`LetterParts.swift`), and it makes
text boxes half a point taller, because a box that is a fraction too short loses its last line or is
laid out without end (`TextBoxHeight.swift`). Expo links the module by itself; Expo Go does not have
it, so check Nastaliq text on iOS in a real build.

## Content: bundled SQLite database

The app reads all content — chapters, grammar topics and practice questions — from a SQLite
database bundled as an asset (`assets/db/quran-grammar.db`, schema v3) through `expo-sqlite`.
It does not bundle the TypeScript lessons and makes no network requests for content.

- The database is generated from `@quran-grammar/core/content` by `npm run db:mobile` at the
  repository root and is git-ignored. `npm run db -w @quran-grammar/mobile`
  (`scripts/ensure-db.mjs`) generates it when it is missing or not schema v3 (`-- --force`
  always regenerates it) and writes `assets/db/quran-grammar.json`, a small manifest with the
  database's `content_version.content_sha256`. The `start`, `android`, `ios` and `export`
  scripts, `npm run dev:android|ios` and `npm run build:android:apk` run it first.
- `metro.config.js` adds `db` to Metro's asset extensions on top of Expo's monorepo defaults.
- `src/data/repository.ts` opens it with `PRAGMA query_only` and checks `content_version`; the app
  never writes to it. iOS reads the file where it is, inside the app. Android keeps it compressed in
  the APK, so the first launch unpacks it into the SQLite directory as
  `quran-grammar-<hash prefix>.db`. AsyncStorage records that file and its hash; later launches open
  it directly. When a new build bundles different content, the asset is unpacked again and the
  previous file deleted.
- `src/data/queries.ts` rebuilds a chapter's `StudyData` in ten indexed queries regardless of
  its length; the six most recent chapters stay cached in memory. `src/state/content-hooks.ts`
  provides `useTopics()`, `useTopic(id)` and `usePracticeQuestions(filter)`.
- A loading spinner shows while the database opens or a chapter loads. A chapter change clears
  the previous chapter immediately; late results for an earlier selection are ignored. Read
  failures show an error with a retry action.

## Study flow

- Tap a word to see its meaning, segments, root meaning, morphology,
  syntax, rules and related words. Verbs also show باب، ماضی، مضارع، وزن.
- Choose Surah or Juz in the native catalog sheet, then use the chapter's own
  ayah picker. The catalog lists all 114 surahs and 30 juz and finds a surah by its name or
  number, or an ayah by a reference such as 2:255. Expand a Juz to choose one of its surahs;
  Juz 16 opens Al-Kahf at ayah 75 and Juz 23 opens Ya-Sin at ayah 28.
- The compact Filter button reveals part-of-speech filters and the word-meaning
  toggle; full ayah context and translation stay visible.
- Study, Practice Grammar and Settings use English controls by default. Settings switches
  the interface and counts between English and Urdu, persists the preference,
  and leaves all Quranic Arabic and Urdu learning explanations unchanged.
- Settings also holds the theme, reading layout, translation, fonts and text sizes, and the
  Quranic Arabic Corpus and Quran.com credits under About.
- A floating bottom dock switches Study, Practice Grammar and Settings. Practice Grammar has a
  lesson and multiple-choice questions for every grammar topic, and a quick practice on Al-Fatihah.
- Native back, dismissal gestures and the close/return controls leave the detail
  screen. Previous/next stay within the current surah.
- A word route selects the chapter encoded in its occurrence ID. Malformed,
  unavailable and nonexistent occurrence links show a return-to-study action.

The Quran and Urdu fonts of Settings are bundled locally, with their licence notices under
`assets/fonts/`.

## Checks

```sh
npm run typecheck --workspace=@quran-grammar/mobile
npm run export --workspace=@quran-grammar/mobile
npm test --workspace=@quran-grammar/mobile
```

An export verifies native JavaScript and asset bundling, not device rendering or
an installable APK/IPA. Device testing and store signing are separate steps.
Before store publication, confirm the app identifiers, replace the scaffold app
icon, and complete scholar review of the teaching draft.

### Previous redesign verification on 2026-10-23

- SDK compatibility check and TypeScript check passed with React Native 0.86.3.
- iOS and Android production JavaScript/asset exports passed after the final UI
  and language-setting changes.
- Ran the redesigned app in Expo Go 57.0.9 on iPhone 17 Pro (iOS 26.5). Checked
  the reader and floating dock, catalog sheet, disabled availability, Juz 1
  partial-preview label, ayah 5 jump, root/باب detail, next-word navigation,
  segment selection, rule expansion, closing detail and grammar view.
- Completed practice with one wrong and two correct answers; the result was
  correctly 2/3. Restart cleared the answers and disabled Check answer until a
  new choice. Explanations appeared after both correct and incorrect choices.
- Verified cancelling a staged Juz selection keeps the reader in Surah mode.
- Checked English/Urdu controls and counts; saved Urdu persisted across reload.
  Restored English afterward. Learning text stayed unchanged.
- Checked that hiding word meanings preserves the full ayah translation and
  restored the default collapsed filter panel afterward.
- Simulated an API 503 using a temporary local proxy, observed the error/retry
  screen, restored the real backend and verified that retry loaded the lesson.
- Launched Expo Go on the existing Pixel 7 / Android 16 emulator and checked
  the first reader screen, Arabic/Urdu rendering and application logs. Android
  interaction flows still need a manual pass because the desktop automation
  interface cannot attach to the emulator window.
- Installed the rebuilt `build/quran-grammar.apk` on that emulator and launched
  the standalone app with Metro stopped. Its bundled JavaScript rendered the new
  selectors, floating dock and complete first ayah with the saved Urdu interface
  preference.
  App-specific runtime logs had no JavaScript or Android fatal errors. This APK
  is signed for local testing.
- Regression checks cover Quran and English control row direction under both
  LTR and RTL native layouts. No global RTL setting is changed. The native switch
  and Android app theme explicitly use the app's light color scheme.
- No store publication was performed.

### Multi-surah verification on 2026-10-23

- TypeScript, all four native regression tests, and the installed Expo 57 ESLint
  configuration passed (16 source files, zero errors and warnings).
- Shared-core tests cover all 11 lessons, all 230 word occurrences, the exact
  Arabic inventory for the 201 added words, complete rule/phrase references,
  availability, and the identified grammar edge cases. These are technical
  checks, not a scholarly review of the AI-assisted Urdu draft.
- On iPhone 17 Pro / iOS 26.5 with Expo Go 57.0.9, selected Juz 30, expanded its
  partial preview, and loaded An-Nas. Its selector offered exactly six ayahs;
  jumping to ayah 5 opened the quadriliteral verb analysis with the correct root,
  form, and 14/20 occurrence counter. Closing returned to An-Nas. Grammar view
  showed the selected chapter's syntax without Fatihah-only practice.
- Fixed a native sheet height issue that left the last catalog row beyond the
  visible scroll area. Verified Juz 30 expansion after the fix. Available lessons
  appear first in both catalogs; canonical catalog numbering is unchanged.
- Stopped the local API, opened the Al-Ikhlas occurrence deep link, and verified
  the error screen required choosing the saved lesson. The saved lesson displayed
  the passive verb analysis and correct 10/15 counter. Settings showed Offline
  content and the AI-assisted/scholar-review-pending notice. After restoring the
  API, Try again changed the status to Connected.
- Installed the final testing APK on Pixel 7 / Android 16 and cold-launched it
  with Metro stopped. The reader rendered Arabic and Urdu correctly, retaining
  the saved Urdu interface preference. App-specific logs showed no JavaScript or
  Android fatal errors. Android tap-through flows remain unverified because the
  desktop automation interface cannot attach to the emulator window.
- With Metro still stopped, opened the installed Android app through the An-Nas
  word deep link against the public API. It rendered يُوَسْوِسُ, the quadriliteral
  root و س و س, root meaning, dictionary entry, and the correct 14/20 counter.
  App-specific logs remained free of JavaScript and Android fatal errors.

### Android interaction verification on 2026-11-06

- Rebuilt the current branch's standalone test APK and installed it on the
  `repro36` Android 36 emulator. Metro was stopped for the interaction checks.
- Checked Arabic/Urdu rendering, the initially collapsed filter panel, and an
  ayah-picker jump from Al-Fatihah 1 to 7 with the correct visible words.
- Opened the Juz catalog: Juz 1 and 30 are partial previews; unavailable Juz
  entries are disabled. Expanded Juz 30 and selected Al-Fil; its reader reset
  to ayah 1 and showed its own occurrences.
- Opened Al-Fil's first word, moved to the second occurrence, and checked the
  `2 / 23` counter, تَرَ, contextual Urdu meaning and ر أ ي root analysis.
- Changed the interface to Urdu, cold-launched the standalone app, and verified
  the saved preference and Urdu ayah numeral. Restored English afterward.
- Evidence remains local in `build/verification/android-initial.png` and
  `build/verification/android-word.png`. App-specific fatal/JavaScript logs were
  checked separately. This first check covered the 11-Surah edition. The held
  long-chapter checks were subsequently completed in the private preview below.
  No new iOS device test was performed.

### Held-draft scroll regression on 2026-11-06

An isolated local Metro fixture supplied all five held draft chapters to a private
Android preview with a persistent scholarly-review-pending banner. The actual
registry, API and databases stayed at eleven Surahs. This exposed a native race:
Juz 23 selected Ya-Sin 28, but an early scroll command was clamped to the previous
short chapter's content extent and settled around ayah 6. The reader now waits for
current chapter/view measurements and confirms the native offset before ending a
pending jump. Old surfaces cannot update the new reading state; manual dragging
resumes normal ayah tracking.

On the `repro36` Android 36 emulator, checked Juz 23 → Ya-Sin 28, manual scrolling
back to 27/Juz 22, Juz 16 → Al-Kahf 75, manual scrolling to 74/Juz 15 and a same-chapter
jump back to 75. Al-Kahf's full 1,579-word reader opened occurrence 18:75:1 with the
correct 1129/1579 counter, root and verb paradigm; closing retained the reader's
position. Study/Grammar switching started fresh at ayah 1 without stale geometry.
App-specific fatal/JavaScript error logs were empty.

The stable eleven-Surah APK was rebuilt, installed and cold-launched afterwards;
the private fixture was removed from the emulator. Native scroll tests and both
platform exports pass. The iOS simulator interaction regression below also passed;
no physical phone was tested. Exact source hashes and local evidence references are in
[`codex-native-verification.json`](../../content-pipeline/reports/codex-native-verification.json).
### iOS held-draft interaction verification on 2026-11-06

A headless XCTest UI runner drove Expo Go 57.0.9 on the existing iPhone 17 Pro /
iOS 26.5 simulator, using the isolated pending-review fixture. Native taps and
drags passed all ten checkpoints: Juz 23 → Ya-Sin 28 and manual 27/Juz 22;
Juz 16 → Al-Kahf 75 and manual 74/Juz 15; a same-chapter return to 75;
18:75:1's occurrence counter, root and visible verb paradigm; modal return;
and Grammar/Study resets to ayah 1/Juz 15. Assertions checked hittable target
words and current Juz values, alongside screenshots and accessibility snapshots.

The successful XCTest result has one test case and zero failures. The fixture's
scroll coordinator, reader, picker, word detail and provider bytes matched the
tracked source. Retained app logs had no matched JavaScript fatal signatures;
Apple limited logging during repeated accessibility queries, so this is not a
claim of exhaustive runtime-log coverage. The temporary runner was removed,
the separate Metro server stopped, and the simulator returned to shutdown.

Evidence and source/data hashes are recorded in the verification JSON linked
above; local screenshots and accessibility snapshots are under
`build/verification/ios-*`. This tested offline navigation in Expo Go, without
activating the held lessons. API mode, a physical iPhone and a standalone iOS IPA
were not part of this regression. Scholarly review remains pending.
