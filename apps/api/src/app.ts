import express, { type ErrorRequestHandler, type Response } from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import {
  matchesWord,
  type ContentRepository,
  type PartOfSpeechFilter,
  type PracticeQuestionFilter,
} from '@quran-grammar/core';
import {
  createRateLimit,
  readReports,
  reportOwnFailure,
  serverReport,
  type ErrorLog,
} from './error-log';
import type { ReviewStore } from './reviews';

export type ContentSource = 'postgres' | 'bundled';

export interface AppOptions {
  /** Content source: Postgres (DATABASE_URL) in production, bundled lessons otherwise. */
  repository: ContentRepository;
  /** Reported by /api/health; it can change while the API runs. Defaults to 'bundled'. */
  source?: () => ContentSource;
  allowedOrigins?: string[];
  webDist?: string;
  /** Temporary scholar review marks; the web app hides the feature without it. */
  reviews?: ReviewStore;
  /** Where error reports go; without it the errors route does not exist. */
  errorLog?: ErrorLog;
}

const defaultOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const filters = new Set<PartOfSpeechFilter>([
  'all',
  'noun',
  'adjective',
  'verb',
  'particle',
  'pronoun',
]);
const failure = (code: string, message: string) => ({ error: { code, message } });
const topicId = /^[a-z0-9-]{1,64}$/;
const cacheable = 'public, max-age=300';
const gzipAsync = promisify(gzip);
/** JSON bodies from this size are gzipped (Al-Baqarah's lesson: 7.7 MB of JSON, 1.2 MB gzipped). */
const compressFromBytes = 16 * 1024;

export function createApp(options: AppOptions) {
  const { repository, reviews, errorLog } = options;
  const source = options.source ?? (() => 'bundled');
  const app = express();
  const origins = new Set(options.allowedOrigins ?? defaultOrigins);
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  // Behind the Caddy proxy (a private address) req.ip is the visitor, not the proxy.
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use('/api', (req, res, next) => {
    const origin = req.get('Origin');
    if (origin && !origins.has(origin)) {
      res.status(403).json(failure('ORIGIN_NOT_ALLOWED', 'This origin is not allowed.'));
      return;
    }
    next();
  });
  // Large lessons travel gzipped when the client accepts it (browsers, Node fetch, React Native).
  // The repository returns the same object for a lesson every time, so it is compressed only once.
  const gzipped = new WeakMap<object, Promise<Buffer>>();
  app.use('/api', (req, res, next) => {
    res.vary('Accept-Encoding');
    if (req.acceptsEncodings('gzip', 'identity') !== 'gzip') return next();
    const json = res.json.bind(res);
    res.json = (body: object) => {
      let pending = gzipped.get(body);
      if (!pending) {
        const text = JSON.stringify(body);
        if (Buffer.byteLength(text) < compressFromBytes) return json(body);
        pending = gzipAsync(text, { level: 6 });
        gzipped.set(body, pending);
        pending.catch(() => gzipped.delete(body));
      }
      pending
        .then((compressed) => {
          res.type('application/json; charset=utf-8');
          res.set('Content-Encoding', 'gzip');
          res.send(compressed);
        })
        .catch(next);
      return res;
    };
    next();
  });
  app.use(
    '/api',
    cors({
      origin: (origin, callback) => callback(null, !origin || origins.has(origin)),
      methods: ['GET', 'HEAD', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
      maxAge: 86400,
    }),
  );

  app.get('/api/health', (_req, res) => {
    res
      .set('Cache-Control', 'no-store')
      .json({ status: 'ok', service: 'quran-grammar-api', schemaVersion: 1, source: source() });
  });

  app.get('/api/v1/surahs', async (_req, res) => {
    const surahs = await repository.listSurahs();
    res.set('Cache-Control', cacheable).json({ surahs });
  });

  app.get('/api/v1/surahs/:surahId', async (req, res) => {
    if (!/^[1-9][0-9]{0,2}$/.test(req.params.surahId)) {
      res
        .status(400)
        .json(failure('INVALID_SURAH', 'Surah must be a positive numeric identifier.'));
      return;
    }
    const study = await repository.getStudy(Number(req.params.surahId));
    if (!study) {
      res
        .status(404)
        .json(
          failure(
            'SURAH_NOT_FOUND',
            'Study content for this Surah is not available in this edition.',
          ),
        );
      return;
    }
    res.set('Cache-Control', cacheable).json(study);
  });

  app.get('/api/v1/surahs/:surahId/words/:id', async (req, res) => {
    if (
      !/^[1-9][0-9]{0,2}$/.test(req.params.surahId) ||
      !/^\d{1,3}:\d{1,3}:\d{1,3}$/.test(req.params.id)
    ) {
      res.status(400).json(failure('INVALID_WORD', 'Word identifiers use surah:ayah:position.'));
      return;
    }
    const study = await repository.getStudy(Number(req.params.surahId));
    if (!study) {
      res
        .status(404)
        .json(
          failure(
            'SURAH_NOT_FOUND',
            'Study content for this Surah is not available in this edition.',
          ),
        );
      return;
    }
    const word = study.words.find((entry) => entry.id === req.params.id);
    if (!word) {
      res.status(404).json(failure('WORD_NOT_FOUND', 'This word occurrence is not available.'));
      return;
    }
    res.set('Cache-Control', cacheable).json({
      word,
      root: word.root ? study.roots[word.root] : null,
      verbForm: study.verbForms[word.id] ?? null,
      rules: study.rules.filter((rule) => word.ruleIds.includes(rule.id)),
    });
  });

  app.get('/api/v1/search', async (req, res) => {
    const query = req.query.q ?? '';
    const pos = req.query.pos ?? 'all';
    const surahId = req.query.surah ?? '1';
    if (
      typeof query !== 'string' ||
      query.length > 120 ||
      typeof surahId !== 'string' ||
      !/^[1-9][0-9]{0,2}$/.test(surahId) ||
      typeof pos !== 'string' ||
      !filters.has(pos as PartOfSpeechFilter)
    ) {
      res
        .status(400)
        .json(
          failure(
            'INVALID_SEARCH',
            'Use one q string of at most 120 characters, a valid pos filter, and one numeric surah identifier.',
          ),
        );
      return;
    }
    const study = await repository.getStudy(Number(surahId));
    if (!study) {
      res
        .status(404)
        .json(failure('SURAH_NOT_FOUND', 'Study content for this Surah is not available.'));
      return;
    }
    const words = study.words.filter((word) =>
      matchesWord(word, study, query, pos as PartOfSpeechFilter),
    );
    res.json({ query: query.trim(), pos, surah: study.surah.number, total: words.length, words });
  });

  app.get('/api/v1/topics', async (_req, res) => {
    const topics = await repository.listTopics();
    res.set('Cache-Control', cacheable).json({ topics });
  });

  app.get('/api/v1/topics/:topicId', async (req, res) => {
    if (!topicId.test(req.params.topicId)) {
      res
        .status(400)
        .json(failure('INVALID_TOPIC', 'Topic identifiers use lowercase letters, digits and hyphens.'));
      return;
    }
    const topic = await repository.getTopic(req.params.topicId);
    if (!topic) {
      res.status(404).json(failure('TOPIC_NOT_FOUND', 'This grammar topic is not available.'));
      return;
    }
    res.set('Cache-Control', cacheable).json(topic);
  });

  app.get('/api/v1/practice', async (req, res) => {
    const { topic, set } = req.query;
    let filter: PracticeQuestionFilter;
    if (typeof topic === 'string' && set === undefined && topicId.test(topic)) {
      filter = { topicId: topic };
    } else if (set === 'fatihah' && topic === undefined) {
      filter = { set: 'fatihah' };
    } else {
      res
        .status(400)
        .json(
          failure(
            'INVALID_PRACTICE',
            'Use exactly one of topic=<topic id> or set=fatihah.',
          ),
        );
      return;
    }
    if (
      'topicId' in filter &&
      !(await repository.listTopics()).some((entry) => entry.id === filter.topicId)
    ) {
      res.status(404).json(failure('TOPIC_NOT_FOUND', 'This grammar topic is not available.'));
      return;
    }
    const questions = await repository.getPracticeQuestions(filter);
    res.set('Cache-Control', cacheable).json({ questions });
  });

  // TEMPORARY scholar review of the grammar lessons (reviews.ts).
  const reviewList = () => ({ enabled: !!reviews, reviews: reviews?.list() ?? [] });
  app.get('/api/v1/reviews', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(reviewList());
  });
  if (reviews) {
    app.post('/api/v1/reviews', express.json({ limit: '2kb' }), async (req, res) => {
      const { topicId: id, reviewer, reviewed } = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof reviewer === 'string' ? reviewer.trim().replace(/\s+/g, ' ') : '';
      if (
        typeof id !== 'string' ||
        !topicId.test(id) ||
        typeof reviewed !== 'boolean' ||
        !name ||
        name.length > 80 ||
        /\p{Cc}/u.test(name)
      ) {
        res
          .status(400)
          .json(
            failure(
              'INVALID_REVIEW',
              'Send JSON with topicId, reviewed (true or false) and a reviewer name of at most 80 characters.',
            ),
          );
        return;
      }
      if (!(await repository.listTopics()).some((entry) => entry.id === id)) {
        res.status(404).json(failure('TOPIC_NOT_FOUND', 'This grammar topic is not available.'));
        return;
      }
      await reviews.set(id, name, reviewed);
      res.set('Cache-Control', 'no-store').json(reviewList());
    });
  }

  // Error reports from the phone app and the website (error-log.ts).
  if (errorLog) {
    const windowMs = 10 * 60_000;
    const mayAsk = createRateLimit({ windowMs, perSender: 20, total: 300 });
    // The log keeps a limited number of reports: a flood must not push the real ones out.
    const mayStore = createRateLimit({ windowMs, perSender: 60, total: 600 });
    const refuse = (res: Response) =>
      res
        .status(429)
        .set('Retry-After', '600')
        .json(failure('TOO_MANY_REPORTS', 'Too many error reports. Try again later.'));
    app.post(
      '/api/v1/errors',
      (req, res, next) => {
        if (mayAsk(req.ip ?? '')) next();
        else refuse(res);
      },
      express.json({ limit: '300kb' }),
      async (req, res) => {
        const reports = readReports(req.body);
        // Many large requests at once would fill the memory while the database works.
        req.body = undefined;
        if (reports.length === 0) {
          res
            .status(400)
            .json(
              failure('INVALID_REPORT', 'Send JSON with a reports list of 1 to 20 error reports.'),
            );
          return;
        }
        if (!mayStore(req.ip ?? '', reports.length)) {
          refuse(res);
          return;
        }
        try {
          await errorLog.record(reports);
        } catch (error) {
          console.error(
            'Error reports could not be stored:',
            error instanceof Error ? error.message : 'Unknown error',
          );
          res
            .status(503)
            .json(failure('ERROR_LOG_UNAVAILABLE', 'Error reports cannot be stored right now.'));
          return;
        }
        res.status(204).end();
      },
    );
  }

  // This precedes the SPA fallback so an unknown API route can never return HTML.
  app.use('/api', (_req, res) =>
    res.status(404).json(failure('NOT_FOUND', 'API route not found.')),
  );

  if (options.webDist) {
    const webDist = resolve(options.webDist);
    const indexPath = resolve(webDist, 'index.html');
    if (!existsSync(indexPath)) throw new Error(`WEB_DIST must contain index.html: ${webDist}`);
    // Vite names these files after their content, so a changed file always has a new address.
    app.use(
      '/assets',
      express.static(resolve(webDist, 'assets'), { index: false, maxAge: '1y', immutable: true }),
    );
    // A font keeps its name. The browser draws with its copy at once, so text never changes font while
    // the page opens, and once a day it looks for a newer one meanwhile.
    app.use(
      '/fonts',
      express.static(resolve(webDist, 'fonts'), {
        index: false,
        setHeaders: (res) =>
          res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=2592000'),
      }),
    );
    app.use(express.static(webDist, { index: 'index.html', maxAge: 0 }));
    app.use((req, res, next) => {
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        !extname(req.path) &&
        req.accepts('html')
      ) {
        res.sendFile(indexPath);
      } else {
        next();
      }
    });
  }
  app.use((_req, res) => res.status(404).json(failure('NOT_FOUND', 'Route not found.')));
  // A failure that repeats with every request is recorded once per window.
  const firstReport = createRateLimit({ windowMs: 10 * 60_000, perSender: 1, total: 50 });
  const handleError: ErrorRequestHandler = (error: unknown, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof URIError) {
      res.status(400).json(failure('INVALID_URL', 'The request URL is malformed.'));
      return;
    }
    // Unreadable or oversized request bodies (express.json).
    const status = (error as { status?: unknown } | null)?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json(failure('INVALID_BODY', 'The request body could not be read.'));
      return;
    }
    console.error(
      'Unhandled request error:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    // The route pattern, not the address, so a visitor's search text is never recorded.
    const route = (req.route as { path?: unknown } | undefined)?.path;
    const report = serverReport(
      error,
      'error',
      `${req.method} ${String(route ?? 'unknown route')}`,
    );
    if (errorLog && firstReport(`${report.area} ${report.message}`))
      reportOwnFailure(errorLog, report);
    res.status(500).json(failure('INTERNAL_ERROR', 'Unable to complete this request.'));
  };
  app.use(handleError);
  return app;
}
