// TEMPORARY, web only: scholars mark each grammar lesson as reviewed, under their name. Its strings
// live here, not in the shared core, so the native apps stay unaffected and removal is simple.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import {
  formatCount,
  getUiStrings,
  type GrammarTopicSummary,
  type UiLanguage,
} from '@quran-grammar/core';
import { isTopicId } from '../use-api';
import { openModal } from './modal';

const strings = {
  en: {
    markReviewed: 'Mark as reviewed',
    reviewed: 'Reviewed',
    reviewedBy: 'Reviewed by',
    yourName: 'Your name',
    nameHelp:
      'For people who check the lessons. Everyone can see this name on the lessons you mark. You are asked only once per session.',
    changeName: 'Change reviewer name',
    save: 'Save',
    cancel: 'Cancel',
    saveFailed: 'This could not be saved. Please try again.',
  },
  ur: {
    markReviewed: 'نظرِ ثانی شدہ نشان زد کریں',
    reviewed: 'نظرِ ثانی شدہ',
    reviewedBy: 'نظرِ ثانی:',
    yourName: 'آپ کا نام',
    nameHelp:
      'یہ اسباق جانچنے والوں کے لیے ہے۔ آپ کے نشان زد اسباق پر یہ نام سب کو نظر آئے گا۔ ہر سیشن میں صرف ایک بار پوچھا جاتا ہے۔',
    changeName: 'نام تبدیل کریں',
    save: 'محفوظ کریں',
    cancel: 'منسوخ کریں',
    saveFailed: 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔',
  },
} as const;

interface TopicReview {
  readonly topicId: string;
  readonly reviewer: string;
}

export interface TopicReviews {
  /** Null until loaded, or when the server has the review switched off: nothing is shown. */
  readonly byTopic: ReadonlyMap<string, TopicReview> | null;
  readonly reviewer: string;
  readonly setReviewer: (name: string) => void;
  /** Resolves to false when the mark could not be saved. */
  readonly mark: (topicId: string, reviewer: string, reviewed: boolean) => Promise<boolean>;
}

const endpoint = () => `${(import.meta.env.VITE_API_URL || '').replace(/\/$/, '')}/api/v1/reviews`;
const reviewerKey = 'quran-grammar.reviewer-name';

function parseReviews(payload: unknown): Map<string, TopicReview> | null {
  const { enabled, reviews } = (payload ?? {}) as { enabled?: unknown; reviews?: unknown };
  if (enabled !== true || !Array.isArray(reviews)) return null;
  return new Map(
    (reviews as Partial<TopicReview>[])
      .filter((entry) => isTopicId(entry?.topicId) && typeof entry.reviewer === 'string')
      .map((entry) => [entry.topicId!, entry as TopicReview]),
  );
}

// sessionStorage: a new browser session is treated as a new reviewer and asked again.
function readReviewer() {
  try {
    return sessionStorage.getItem(reviewerKey) ?? '';
  } catch {
    return '';
  }
}

/** Shared marks, reloaded each time the lessons come into view so other scholars' marks appear. */
export function useTopicReviews(active: boolean): TopicReviews {
  const [byTopic, setByTopic] = useState<ReadonlyMap<string, TopicReview> | null>(null);
  const [reviewer, setName] = useState(readReviewer);
  // Only the latest request may update the marks.
  const latest = useRef(0);

  useEffect(() => {
    if (!active) return;
    const request = ++latest.current;
    fetch(endpoint(), { signal: AbortSignal.timeout(15000) })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then((payload) => {
        if (request === latest.current) setByTopic(parseReviews(payload));
      })
      // Studying does not depend on the marks; keep whatever was loaded before.
      .catch(() => undefined);
  }, [active]);

  const setReviewer = useCallback((name: string) => {
    setName(name);
    try {
      sessionStorage.setItem(reviewerKey, name);
    } catch {
      // Kept in memory for this page.
    }
  }, []);

  const mark = useCallback(async (topicId: string, name: string, reviewed: boolean) => {
    const request = ++latest.current;
    try {
      const response = await fetch(endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId, reviewer: name, reviewed }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return false;
      const parsed = parseReviews(await response.json());
      if (request === latest.current) setByTopic(parsed);
      return true;
    } catch {
      return false;
    }
  }, []);

  return { byTopic, reviewer, setReviewer, mark };
}

export function ReviewedBadge({
  topicId,
  language,
  reviews,
}: {
  topicId: string;
  language: UiLanguage;
  reviews: TopicReviews;
}) {
  const review = reviews.byTopic?.get(topicId);
  if (!review) return null;
  return (
    <span className="reviewed-badge">
      <BadgeCheck size={14} aria-hidden="true" />
      <span>
        <span>{`${strings[language].reviewed}${getUiStrings(language).separator}`}</span>
        <bdi>{review.reviewer}</bdi>
      </span>
    </span>
  );
}

export function ReviewProgress({
  topics,
  language,
  reviews,
}: {
  topics: readonly GrammarTopicSummary[];
  language: UiLanguage;
  reviews: TopicReviews;
}) {
  const { byTopic } = reviews;
  if (!byTopic) return null;
  const done = topics.filter((topic) => byTopic.has(topic.id)).length;
  return (
    <small className="review-progress">
      {`${strings[language].reviewed}: ${formatCount(done, language)} / ${formatCount(topics.length, language)}`}
    </small>
  );
}

/** The checkbox at the foot of a lesson, with the once-per-session name popup. */
export function TopicReviewControl({
  topicId,
  language,
  reviews,
}: {
  topicId: string;
  language: UiLanguage;
  reviews: TopicReviews;
}) {
  const text = strings[language];
  const { byTopic, reviewer, setReviewer, mark } = reviews;
  const [asking, setAsking] = useState<'mark' | 'rename' | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!byTopic) return null;
  const review = byTopic.get(topicId);

  const toggle = async (name: string) => {
    setSaving(true);
    setFailed(false);
    const saved = await mark(topicId, name, !review);
    setFailed(!saved);
    setSaving(false);
  };

  return (
    <div className="review-control">
      <label className="review-check">
        <input
          type="checkbox"
          checked={!!review}
          aria-busy={saving}
          onChange={() => {
            if (saving) return;
            if (reviewer) void toggle(reviewer);
            else setAsking('mark');
          }}
        />
        {review ? (
          <span>
            <span>{`${text.reviewedBy} `}</span>
            <bdi>{review.reviewer}</bdi>
          </span>
        ) : (
          <span>{text.markReviewed}</span>
        )}
      </label>
      {reviewer && (
        <button type="button" className="review-name-button" onClick={() => setAsking('rename')}>
          {text.changeName}
        </button>
      )}
      {failed && (
        <p className="review-error" role="alert">
          {text.saveFailed}
        </p>
      )}
      {asking && (
        <ReviewerDialog
          language={language}
          initial={reviewer}
          onCancel={() => setAsking(null)}
          onSave={(name) => {
            setReviewer(name);
            setAsking(null);
            if (asking === 'mark') void toggle(name);
          }}
        />
      )}
    </div>
  );
}

function ReviewerDialog({
  language,
  initial,
  onSave,
  onCancel,
}: {
  language: UiLanguage;
  initial: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const text = strings[language];
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial);
  // A layout effect: closed while still in the page, the dialog returns the focus to the checkbox
  // or the button that opened it.
  useLayoutEffect(() => openModal(dialog.current!), []);
  return (
    <dialog
      ref={dialog}
      className="reviewer-dialog"
      aria-labelledby="reviewer-title"
      // Nested in the lesson dialog, whose own Tab handling must not see these keys.
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onCancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <h2 id="reviewer-title">{text.yourName}</h2>
        <p id="reviewer-help">{text.nameHelp}</p>
        <input
          type="text"
          value={name}
          maxLength={80}
          autoFocus
          autoComplete="name"
          dir="auto"
          aria-labelledby="reviewer-title"
          aria-describedby="reviewer-help"
          onChange={(event) => setName(event.target.value)}
        />
        <div className="reviewer-actions">
          <button type="button" className="action quiet" onClick={onCancel}>
            {text.cancel}
          </button>
          <button type="submit" className="action" disabled={!name.trim()}>
            {text.save}
          </button>
        </div>
      </form>
    </dialog>
  );
}
