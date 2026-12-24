import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  exampleQuranText,
  formatCount,
  getSurahTitle,
  getUiStrings,
  translationText,
  type ReadingFont,
  type ResolvedTopicExample,
  type UiLanguage,
} from '@quran-grammar/core';
import { useLeftAt } from '../left-at';
import { useUrduText } from '../urdu-text';
import type { TopicPlace } from '../practice-history';
import { useTopic } from '../use-api';
import { useKeptPlace } from '../use-kept-place';
import { usePageTitle } from '../use-page-title';
import { usePhoneLayout } from '../use-study';
import { MarkedAyah } from './marked-ayah';
import { clickedBeside, openModal, scrollerOf } from './modal';
import { BackButton, interfaceText, LoadState } from './practice';
import { pauseSignRoom } from './reading';
import { TopicReviewControl, type TopicReviews } from './topic-review';

/**
 * An example. The button at its word opens the word in the ayah; it reaches over the whole card, and
 * the ayah, its translation and the note stay text for screen readers. The ayah has the word
 * highlighted, in the selected Quran font's orthography (see exampleQuranText); text always comes
 * from the API data.
 */
function Example({
  example,
  language,
  quranFont,
  translationId,
  onWord,
}: {
  example: ResolvedTopicExample;
  language: UiLanguage;
  quranFont: ReadingFont;
  translationId: string;
  onWord: (wordId: string) => void;
}) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  const { word } = exampleQuranText(example, quranFont);
  const translation = translationText(example.translations, translationId);
  const reference = `${formatCount(example.surah, language)}:${formatCount(example.ayah, language)}`;
  const Forward = language === 'ur' ? ChevronLeft : ChevronRight;
  return (
    <li className="topic-example" data-example={example.wordId}>
      <div className="topic-example-head ui" {...interfaceText(language)}>
        <span className="topic-reference">
          <span>{`${getSurahTitle(example.surah, language)} `}</span>
          <bdi>{reference}</bdi>
        </span>
        <button
          type="button"
          aria-label={`${ui.wordStudy}: ${word}، ${example.meaningUrdu}`}
          onClick={() => onWord(example.wordId)}
        >
          <span
            className="arabic"
            lang="ar"
            translate="no"
            dir="rtl"
            style={pauseSignRoom(word, quranFont)}
          >
            {word}
          </span>
          <Forward size={18} aria-hidden="true" />
        </button>
      </div>
      <MarkedAyah texts={example} wordId={example.wordId} quranFont={quranFont} />
      {translation && (
        <p className="topic-translation" lang="ur" dir="rtl">
          {urdu(translation)}
        </p>
      )}
      {example.noteUrdu && (
        <p className="topic-note" lang="ur" dir="rtl">
          {urdu(example.noteUrdu)}
        </p>
      )}
    </li>
  );
}

/**
 * Accessible grammar topic card (native modal <dialog>: the rest of the page is inert, Esc and the
 * close button dismiss it, focus returns to the opener). Full-screen on narrow screens.
 */
export function TopicDialog({
  topicId,
  language,
  returnFocus,
  place,
  onClose,
  onWord,
  onPractice,
  reviews,
  translationId,
  quranFont,
}: {
  topicId: string;
  /** Selected Quran font: IndoPak fonts show the examples' IndoPak text. */
  quranFont: ReadingFont;
  /** Selected Urdu translation (Settings). */
  translationId: string;
  language: UiLanguage;
  returnFocus: HTMLElement | null;
  /** Where the reader left the topic for an example or its quiz. */
  place?: TopicPlace | null;
  onClose: () => void;
  /** `top`: how far the topic is scrolled, for the way back. */
  onWord: (wordId: string, top: number) => void;
  onPractice: (topicId: string, top: number) => void;
  reviews: TopicReviews;
}) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  const phone = usePhoneLayout();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const scroller = () => scrollerOf(body.current!, '.topic-shell');
  const { data: topic, error, retry } = useTopic(topicId);
  const handedOff = useRef(false);
  useLeftAt('topic', () => ({ top: scroller().scrollTop, example: null }));
  useKeptPlace(body, {
    sheet: '.topic-shell',
    parts: '.topic-heading > *, .action, .topic-section > h3, .topic-text > p, li, li > *',
    open: topic,
  });

  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  // A layout effect: it closes the dialog while it is still in the page.
  useLayoutEffect(() => {
    const element = dialog.current!;
    // The browser does not always ask before it closes a dialog (a second Back on Android).
    const closed = () => {
      if (!element.open) latestClose.current();
    };
    const close = openModal(element);
    element.addEventListener('close', closed);
    return () => {
      element.removeEventListener('close', closed);
      close();
      // To the button that opened it, unless the topic has led to another screen. After a reload,
      // or when its Surah has been loaded again, that is another element.
      if (handedOff.current) return;
      const buttons = document.querySelectorAll<HTMLElement>(
        `[data-rule="${topicId}"], [data-topic="${topicId}"] .topic-open`,
      );
      const opener = returnFocus?.isConnected
        ? returnFocus
        : [...buttons].find((button) => button.getClientRects().length > 0);
      opener?.focus({ preventScroll: true });
    };
  }, [topicId, returnFocus]);

  // Before the topic is painted: it must not show its top first.
  useLayoutEffect(() => {
    if (!topic) return;
    if (place) scroller().scrollTo(0, place.top);
    const followed = body.current?.querySelector<HTMLElement>(
      `[data-example="${place?.example}"] button`,
    );
    (followed ?? title.current)?.focus({ preventScroll: true });
  }, [topic, place]);

  const topicTitle = topic && (language === 'ur' ? topic.titleUrdu : topic.titleEnglish);
  usePageTitle(topicTitle, language);

  // Keep Tab inside the card even where the browser lets focus reach its own chrome.
  const trapTab = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab' || !dialog.current) return;
    const focusable = [
      ...dialog.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input, [tabindex]:not([tabindex="-1"])',
      ),
    ];
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === title.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const handOff = (action: () => void) => {
    handedOff.current = true;
    action();
  };

  const examples = (list: readonly ResolvedTopicExample[], className = '') => (
    <ul className={`topic-examples ${className}`}>
      {list.map((example) => (
        <Example
          key={`${example.kind}-${example.wordId}`}
          example={example}
          language={language}
          quranFont={quranFont}
          translationId={translationId}
          onWord={(wordId) => handOff(() => onWord(wordId, scroller().scrollTop))}
        />
      ))}
    </ul>
  );
  const section = (id: string, label: string, content: ReactNode) => (
    <section className="topic-section" aria-labelledby={`topic-${id}`}>
      <h3 id={`topic-${id}`} className="ui" {...interfaceText(language)}>
        {label}
      </h3>
      {content}
    </section>
  );
  // At the top for readers who know the topic, and again after its text.
  const practice = topic && (
    <button
      type="button"
      className="action ui"
      {...interfaceText(language)}
      onClick={() => handOff(() => onPractice(topic.id, scroller().scrollTop))}
    >
      {`${ui.practiceThisTopic}${ui.separator}${formatCount(topic.questionCount, language)} ${ui.topicQuestions}`}
    </button>
  );
  return (
    <dialog
      ref={dialog}
      className="topic-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="topic-title"
      onKeyDown={trapTab}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (clickedBeside(event)) onClose();
      }}
    >
      <div className="topic-shell">
        {/* A dialog has a Close button; on phones it is a page with the quiz's Back button. */}
        <header className="topic-header ui" {...interfaceText(language)}>
          {phone && <BackButton language={language} onBack={onClose} />}
          <span className="topic-kicker">{ui.grammarTopics}</span>
          {!phone && (
            <button
              type="button"
              className="round-button"
              aria-label={ui.close}
              title={ui.close}
              onClick={onClose}
            >
              <X size={22} aria-hidden="true" />
            </button>
          )}
        </header>
        <div className="topic-body" ref={body}>
          {!topic ? (
            <>
              <h2 id="topic-title" className="sr-only">
                {ui.grammarTopics}
              </h2>
              <LoadState language={language} error={error} onRetry={retry} />
            </>
          ) : (
            <>
              <div className="topic-heading ui" {...interfaceText(language)}>
                <h2 id="topic-title" ref={title} tabIndex={-1} lang="ur" dir="rtl">
                  {urdu(topic.titleUrdu)}
                </h2>
                <p className="topic-english" lang="en">
                  {topic.titleEnglish}
                </p>
                <p className="topic-summary-lead" lang="ur" dir="rtl">
                  {urdu(topic.summaryUrdu)}
                </p>
                <p className="topic-facts">
                  {[
                    `${formatCount(topic.questionCount, language)} ${ui.topicQuestions}`,
                    `${formatCount(topic.occurrenceCount, language)} ${topic.occurrenceCount === 1 ? ui.topicOccurrence : ui.topicOccurrences}`,
                  ].join(ui.separator)}
                </p>
              </div>
              {practice}
              {topic.explanationUrdu.trim() &&
                section(
                  'explanation',
                  ui.explanation,
                  <div lang="ur" dir="rtl" className="topic-text">
                    {topic.explanationUrdu
                      .split(/\n\s*\n/)
                      .map((paragraph) => paragraph.trim())
                      .filter(Boolean)
                      .map((paragraph, index) => (
                        <p key={index}>{urdu(paragraph)}</p>
                      ))}
                  </div>,
                )}
              {topic.pointsUrdu.length > 0 &&
                section(
                  'points',
                  ui.keyPoints,
                  <ul className="topic-points" lang="ur" dir="rtl">
                    {topic.pointsUrdu.map((point, index) => (
                      <li key={index}>{urdu(point)}</li>
                    ))}
                  </ul>,
                )}
              {topic.examples.length > 0 &&
                section('examples', ui.annotatedExamples, examples(topic.examples))}
              {topic.quranicExamples.length > 0 &&
                section(
                  'more',
                  ui.moreQuranicExamples,
                  examples(topic.quranicExamples, 'topic-more'),
                )}
              {practice}
            </>
          )}
        </div>
        {topic && reviews.byTopic && (
          <footer className="topic-footer ui" {...interfaceText(language)}>
            <TopicReviewControl topicId={topic.id} language={language} reviews={reviews} />
          </footer>
        )}
      </div>
    </dialog>
  );
}
