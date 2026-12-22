import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** TEMPORARY: scholars' "reviewed" marks on grammar lessons, collected in the web app. */
export interface TopicReview {
  readonly topicId: string;
  readonly reviewer: string;
  readonly reviewedAt: string;
}

export interface ReviewStore {
  list(): TopicReview[];
  set(topicId: string, reviewer: string, reviewed: boolean): Promise<void>;
}

interface ReviewEvent {
  topicId: string;
  reviewer: string;
  reviewed: boolean;
  at: string;
}

/** Anonymous visitors can write, so the file may not grow without limit. */
const defaultMaxEvents = 20_000;

function parseEvent(line: string): ReviewEvent | null {
  try {
    const value = JSON.parse(line) as Partial<ReviewEvent> | null;
    return value &&
      typeof value.topicId === 'string' &&
      typeof value.reviewer === 'string' &&
      typeof value.reviewed === 'boolean' &&
      typeof value.at === 'string'
      ? (value as ReviewEvent)
      : null;
  } catch {
    return null;
  }
}

/**
 * An append-only JSON Lines file: every tick and untick stays in it with its name and time, so a
 * mistaken change can be traced and restored. One API process owns the file.
 */
export async function openReviewStore(
  path: string,
  maxEvents = defaultMaxEvents,
): Promise<ReviewStore> {
  await mkdir(dirname(path), { recursive: true });
  // Fails here, at startup, when the location is not writable.
  await appendFile(path, '');
  const text = await readFile(path, 'utf8');
  const current = new Map<string, TopicReview>();
  let events = 0;
  const apply = ({ topicId, reviewer, reviewed, at }: ReviewEvent) => {
    events += 1;
    if (reviewed) current.set(topicId, { topicId, reviewer, reviewedAt: at });
    else current.delete(topicId);
  };
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const event = parseEvent(line);
    if (event) apply(event);
    else console.error('Skipped an unreadable line in the reviews file.');
  }
  // A write cut short by a crash must not swallow the next event.
  if (text && !text.endsWith('\n')) await appendFile(path, '\n');

  let queue: Promise<void> = Promise.resolve();
  return {
    list: () => [...current.values()],
    set(topicId, reviewer, reviewed) {
      const write = queue.then(async () => {
        // Already in that state (e.g. two scholars on one lesson): the first name stands.
        if (current.has(topicId) === reviewed) return;
        if (events >= maxEvents) throw new Error('The reviews file is full.');
        const event = { topicId, reviewer, reviewed, at: new Date().toISOString() };
        await appendFile(path, `${JSON.stringify(event)}\n`);
        apply(event);
      });
      queue = write.catch(() => undefined);
      return write;
    },
  };
}
