import { setImmediate } from 'node:timers/promises';
import pg from 'pg';
import { cachedRepository, type ContentRepository } from '@quran-grammar/core';
import {
  DATABASE_SCHEMA_VERSION,
  createSqlRepository,
  readContentVersion,
  type ContentVersion,
  type SqlExecutor,
} from '@quran-grammar/core/db';

/** The part of pg.Pool the repository uses (lets tests substitute a fake). */
export interface Queryable {
  query(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export function postgresExecutor(pool: Queryable, signal?: AbortSignal): SqlExecutor {
  return {
    async all(sql, params) {
      signal?.throwIfAborted();
      return (await pool.query(sql, [...params])).rows;
    },
  };
}

/**
 * Cached, read-only repository over the `quran_grammar` schema (content is static per sync). A read
 * is several queries; once `signal` is aborted, it fails at the next one.
 */
export function createPostgresRepository(pool: Queryable, signal?: AbortSignal): ContentRepository {
  return cachedRepository(createSqlRepository(postgresExecutor(pool, signal), 'postgres'));
}

/**
 * Postgres until a read fails, then the bundled copy of the same content for as long as the process
 * runs. What was read from Postgres is let go first: both copies together do not fit the memory
 * limit of the container (compose.yaml).
 */
export function withBundledFallback(
  openPostgres: (signal: AbortSignal) => ContentRepository,
  loadBundled: () => Promise<ContentRepository>,
  onSwitch: (error: unknown) => void,
): ContentRepository {
  let open = new AbortController();
  let postgres = openPostgres(open.signal);
  let bundled: Promise<ContentRepository> | undefined;
  const running = new Set<Promise<unknown>>();
  async function switchToBundled(error: unknown) {
    // Reads still under way hold the old copy, and nothing else runs while the lessons are loaded.
    // They end with the query they are at, within the time limits of the pool.
    open.abort();
    open = new AbortController();
    postgres = openPostgres(open.signal);
    await Promise.allSettled(running);
    await setImmediate();
    try {
      const content = await loadBundled();
      onSwitch(error);
      return content;
    } catch {
      // Nothing to fall back to: this read fails, and the next one asks Postgres again.
      bundled = undefined;
      throw error;
    }
  }
  async function read<T>(query: (content: ContentRepository) => Promise<T>): Promise<T> {
    if (!bundled) {
      const reading = query(postgres);
      running.add(reading);
      try {
        return await reading;
      } catch (error) {
        // Reads that fail together switch once.
        bundled ??= switchToBundled(error);
      } finally {
        running.delete(reading);
      }
    }
    return query(await bundled);
  }
  return {
    listSurahs: () => read((content) => content.listSurahs()),
    getStudy: (surah) => read((content) => content.getStudy(surah)),
    listTopics: () => read((content) => content.listTopics()),
    getTopic: (id) => read((content) => content.getTopic(id)),
    getPracticeQuestions: (filter) => read((content) => content.getPracticeQuestions(filter)),
  };
}

/** Throws unless the database holds a complete schema-v3 copy. */
export async function checkPostgresContent(pool: Queryable): Promise<ContentVersion> {
  const version = await readContentVersion(postgresExecutor(pool), 'postgres');
  if (!version) throw new Error('quran_grammar.content_version is empty; run npm run db:sync');
  if (version.database_schema_version !== DATABASE_SCHEMA_VERSION)
    throw new Error(
      `quran_grammar schema version ${version.database_schema_version} ≠ ${DATABASE_SCHEMA_VERSION}; run npm run db:sync`,
    );
  return version;
}

/**
 * A small pool for a read-only role. Every session is read-only and statements are time-limited,
 * so a slow or hostile request cannot hold the shared Supabase database.
 */
export function createPostgresPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    query_timeout: 10_000,
    application_name: 'quran-grammar-api',
    options: '-c default_transaction_read_only=on',
  });
  pool.on('error', (error) => console.error('Postgres pool error:', error.message));
  return pool;
}
