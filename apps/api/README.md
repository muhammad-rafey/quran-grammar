# Node API

The backend serves study content, grammar topics and practice questions to the React web app. It has no accounts or API keys. Its content comes from a `ContentRepository`:

- `DATABASE_URL` set: the home-server Supabase Postgres copy (schema `quran_grammar`, schema version 3) through a read-only role, a pool of at most 4 connections, read-only sessions and a 5 s statement timeout. Results are cached in memory, since the content only changes with a sync and redeploy.
- otherwise, or when Postgres is unreachable or not a schema-v3 copy at startup, or when a read from it fails later: the bundled lessons from `@quran-grammar/core/content`. These hold the same content. After a failed read the API stays with them until it is restarted. They are the JSON files `packages/core/data/lessons/surah-1.json` … `surah-114.json`, read from disk; `npm run build` copies them to `dist/data/lessons` next to `dist/server.js`, and `QG_LESSONS_DIR` overrides the location.

`/api/health` reports which one is in use at that moment as `source` (`"postgres"` or `"bundled"`). The Expo app reads the bundled SQLite file built by `npm run db:mobile`; it uses this API only to send error reports.

From the repository root:

```sh
npm run dev --workspace=@quran-grammar/api
npm run build --workspace=@quran-grammar/api
npm run start --workspace=@quran-grammar/api
```

Environment variables:

| Variable          | Default                                       | Purpose                                                                         |
| ----------------- | --------------------------------------------- | ------------------------------------------------------------------------------- |
| `PORT`            | `4000`                                        | HTTP port                                                                       |
| `HOST`            | `0.0.0.0`                                     | Bind address; allows a physical device on your LAN to reach development         |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated browser origins; no wildcards or paths                          |
| `WEB_DIST`        | unset                                         | Absolute or process-relative web build folder containing `index.html`; optional |
| `DATABASE_URL`    | unset                                         | Postgres content source, e.g. `postgresql://quran_grammar_reader:<pw>@supabase-db:5432/postgres` |
| `ERROR_LOG_DATABASE_URL` | unset                                  | Postgres URL of the error log (see below); without it `/api/v1/errors` does not exist |
| `REVIEWS_FILE`    | unset                                         | File for the temporary lesson reviews; the review is off without it (`npm run dev` sets it) |
| `QG_LESSONS_DIR`  | unset                                         | Directory holding `surah-N.json` lessons; defaults to `dist/data/lessons` or `packages/core/data/lessons` |

Native requests without an Origin header are accepted. CORS is a browser policy, not authentication; this is a public API; its only writes are the error reports and the temporary lesson review below. Set the deployed web origin explicitly if using different web and API origins.

| GET endpoint                        | Response                                                      |
| ----------------------------------- | ------------------------------------------------------------- |
| `/api/health`                       | Health status, schema version and content `source`            |
| `/api/v1/surahs`                    | `{ surahs: [summary] }`                                       |
| `/api/v1/surahs/1`                  | Direct `StudyData` object; each ayah has `translations` keyed by translation id |
| `/api/v1/surahs/1/words/1%3A5%3A2`  | `{ word, root, verbForm, rules }`; absent root/form is `null` |
| `/api/v1/search?q=استفعال&pos=verb` | `{ query, pos, total, words }`                                |
| `/api/v1/topics`                    | `{ topics: GrammarTopicSummary[] }` in display order          |
| `/api/v1/topics/haal`               | `GrammarTopicDetail`; id must match `^[a-z0-9-]{1,64}$`       |
| `/api/v1/practice?topic=haal`       | `{ questions: PracticeQuestion[] }` for one topic             |
| `/api/v1/practice?set=fatihah`      | `{ questions }` for the three Al-Fatihah questions            |
| `/api/v1/reviews`                   | `{ enabled, reviews: [{ topicId, reviewer, reviewedAt }] }`   |

**Temporary lesson review.** While scholars review the grammar topics, `POST /api/v1/reviews` with JSON `{ topicId, reviewer, reviewed }` marks or unmarks one and returns the same list as the GET. Every change is appended to `REVIEWS_FILE` (JSON Lines) with its name and time, so mistaken changes can be traced; at most 20,000 changes are accepted. There is no sign-in: anyone who can open the web app can mark a lesson, and the names are public. Only one API process may use the file. To remove the feature, delete `src/reviews.ts`, the routes in `src/app.ts`, `REVIEWS_FILE` and its volume in `compose.yaml`, and `apps/web/src/components/topic-review.tsx` with its uses.

**Error reports.** `POST /api/v1/errors` with JSON `{ reports: [ErrorReport] }` (1 to 20, `packages/core/src/error-report.ts`) stores crashes and errors from the phone app and the website; the API adds its own failed requests and crashes. It answers 204, 400 `INVALID_REPORT` when no report is valid, 429 `TOO_MANY_REPORTS` (20 requests per sender and 300 in total every 10 minutes) and 503 `ERROR_LOG_UNAVAILABLE`; senders keep their reports and try again after the last two. See [Error log](#error-log) for the set-up and for reading the reports.

Topic and practice routes return 400 (`INVALID_TOPIC`, `INVALID_PRACTICE`) for malformed or ambiguous queries (practice needs exactly one of `topic` or `set=fatihah`) and 404 `TOPIC_NOT_FOUND` for unknown topics.

Search accepts up to 120 characters, normalizes Arabic diacritics and common Urdu letter variants, and supports `all`, `noun`, `adjective`, `verb`, `particle`, `pronoun`. The `noun` filter includes adjectives. Omitting `q` returns all words matching the filter. Duplicate query values and invalid filters return HTTP 400. Unsupported surahs, word occurrences, and API paths return JSON 404 responses. Error shape: `{ "error": { "code": "...", "message": "..." } }`.

When `WEB_DIST` is set, non-API page routes fall back to the SPA entry point. Missing files and unknown API routes still return 404; API errors never silently become HTML.

## Content databases (schema v3)

`@quran-grammar/core/db` holds the shared table definitions, row mapping and SQL; `src/db/cli.ts` builds and verifies the copies. Every command verifies the copy by reading every table back and comparing it with the bundled lessons and the built grammar content.

Schema v3 stores ayah translations separately: `ayahs` keeps only `(surah, number)`; `translations (id, position, resource_id, name_english, name_urdu)` is the catalog (`translationEditions` in `packages/core/src/translations.ts`, in display order) and `ayah_translations (surah, ayah, position, translation_id, text)` holds the text. The Postgres sync drops the v2 `translation_urdu`, `theme_urdu` and `tafsir_urdu` columns from `ayahs`.

| Command (repository root)                          | Result                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| `npm run db:sqlite`                                | `build/db/quran-grammar.sqlite`                                       |
| `npm run db:mobile`                                | `apps/mobile/assets/db/quran-grammar.db` (git-ignored app asset)      |
| `npm run db:verify-sqlite -w @quran-grammar/api`   | Verify a SQLite file                                                  |
| `npm run db:sync`                                  | Load and verify Postgres through `QG_PSQL` (one transaction)          |
| `npm run db:verify`                                | Verify the SQLite copy, then Postgres through `QG_PSQL`               |
| `npm run db:verify-postgres -w @quran-grammar/api` | Verify Postgres through `QG_PSQL`                                     |
| `npm run db:postgres-role-sql -w @quran-grammar/api` | Print the read-only role SQL below                                  |

`QG_PSQL` is a psql command line for an administrator, for example `ssh <server> docker exec -i supabase-db psql -U postgres -d postgres`. The sync creates any new tables, truncates and reloads all content, and never grants anything.

### Read-only role for the API (run once, as `postgres`)

```sql
-- psql -v reader_password='<generated password>' -f role.sql
do $$ begin
  if not exists (select from pg_roles where rolname = 'quran_grammar_reader') then
    create role quran_grammar_reader login;
  end if;
end $$;
alter role quran_grammar_reader with login password :'reader_password';
alter role quran_grammar_reader set default_transaction_read_only = on;
alter role quran_grammar_reader set statement_timeout = '5s';
grant usage on schema quran_grammar to quran_grammar_reader;
grant select on all tables in schema quran_grammar to quran_grammar_reader;
alter default privileges in schema quran_grammar grant select on tables to quran_grammar_reader;
```

The default privileges cover tables a later sync creates as `postgres`. Then put the URL in an untracked `.env` beside `compose.homeserver.yaml` (the app container joins the external `supabase_default` network, so `supabase-db` resolves):

```sh
DATABASE_URL=postgresql://quran_grammar_reader:<password>@supabase-db:5432/postgres
```

Never commit this file. URL-encode the password if it contains reserved characters.

## Error log

Error reports are kept in the same Supabase Postgres, in their own schema `quran_grammar_logs`, because `quran_grammar` holds only study content and is replaced by every sync. The API's role `quran_grammar_logger` may only call the function that adds reports: it cannot read, change or delete them. Reports are deleted after 90 days (the privacy policy says so; the API sees to it at start, once a day and with every new report) and at most 20,000 are kept.

Set it up once, as `postgres`; running it again is safe and keeps the reports:

```sh
npm run -s db:postgres-error-log-sql -w @quran-grammar/api > error-log.sql
psql -v logger_password='<generated password>' -f error-log.sql
```

Then add the URL to the same untracked `.env` and recreate the container:

```sh
ERROR_LOG_DATABASE_URL=postgresql://quran_grammar_logger:<password>@supabase-db:5432/postgres
```

The API records its own failures once per problem every 10 minutes, however many requests fail. When the study content could not be read from Postgres (`area` is `startup` or `content database`), the log is probably out of reach as well: the report is kept in memory and tried again, at least every 10 minutes, for a day.

To stop keeping reports, take the URL out again and drop the schema (`drop schema quran_grammar_logs cascade;`): only the API deletes the last ones.

To read the reports, open Supabase Studio → Table Editor → schema `quran_grammar_logs`, or run:

```sql
-- One line per problem, most recent first
select * from quran_grammar_logs.error_summary;
-- Everything known about one of them
select * from quran_grammar_logs.errors where id = '<last_id>';
```

| `kind`    | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `crash`   | An uncaught error stopped the app, or the API process                                      |
| `error`   | An uncaught error; the app carried on (`area` = `promise` for a failed background task)     |
| `screen`  | A screen could not be drawn; the reader saw the error screen with "Try again"              |
| `handled` | The app noticed the failure itself, e.g. a Surah or font that did not load (see `area`)    |
| `closed`  | The app was in use and ended without a JavaScript error: usually a crash in native code. The stack of those is only in Play Console (Android vitals) and Xcode (Organizer → Crashes) |
