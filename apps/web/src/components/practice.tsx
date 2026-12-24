import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import {
  formatCount,
  getSurahTitle,
  getUiStrings,
  gradePracticeAnswer,
  normalizeText,
  practiceOptionText,
  searchTopics,
  shownOptions,
  type GrammarTopicSummary,
  type PracticeQuestion,
  type ReadingFont,
  type UiLanguage,
} from '@quran-grammar/core';
import { MarkedAyah } from './marked-ayah';
import { prefersSearchFocus } from './picker-dialog';
import { SearchField } from './search-field';
import { ReviewedBadge, ReviewProgress, type TopicReviews } from './topic-review';
import { calmScroll } from '../hold-in-place';
import type { LoadError } from '../load-resource';
import { ignoreSecondTap } from '../reader-input';
import { useUrduText } from '../urdu-text';
import { usePractice, useTopics, type PracticeFilter } from '../use-api';
import { usePageTitle } from '../use-page-title';

/** Language and direction of interface text, for the elements inside Urdu or Arabic content. */
export const interfaceText = (language: UiLanguage) =>
  ({ lang: language, dir: language === 'ur' ? 'rtl' : 'ltr' }) as const;

/**
 * The Back button of what lies above another screen (a quiz, a topic, an example's word): arrow +
 * label in the interface language. It runs the same step back as the browser's Back button (App →
 * practice-history.ts).
 */
export function BackButton({ language, onBack }: { language: UiLanguage; onBack: () => void }) {
  const Arrow = language === 'ur' ? ArrowRight : ArrowLeft;
  return (
    <button type="button" className="back-button ui" {...interfaceText(language)} onClick={onBack}>
      <Arrow size={20} aria-hidden="true" />
      <span>{getUiStrings(language).back}</span>
    </button>
  );
}

/** Two or three answers stand side by side unless one of them would fill more than two lines. */
const isLong = ({ text }: { text: string }) => text.length > 24;

/** The ayah of a question about one of its words. */
function QuestionAyah({
  question: { ayah, wordId },
  language,
  quranFont,
}: {
  question: PracticeQuestion;
  language: UiLanguage;
  quranFont: ReadingFont;
}) {
  if (!ayah || !wordId) return null;
  const ui = getUiStrings(language);
  const [surah, number] = wordId.split(':').map(Number);
  return (
    <figure className="practice-ayah">
      <MarkedAyah texts={ayah} wordId={wordId} quranFont={quranFont} />
      <figcaption {...interfaceText(language)}>
        {`${getSurahTitle(surah!, language)}${ui.separator}${ui.ayah} ${formatCount(number!, language)}`}
      </figcaption>
    </figure>
  );
}

/** One multiple-choice quiz: choose, check, explanation, next, score and restart. */
export function QuizRunner({
  questions,
  language,
  name,
  title,
  subtitle,
  onBack,
  onWord,
  quranFont,
}: {
  questions: readonly PracticeQuestion[];
  language: UiLanguage;
  /** Selected Quran font: IndoPak fonts show Quranic word options in IndoPak text. */
  quranFont: ReadingFont;
  /** Name of the quiz in the interface language, for screen readers. */
  name: string;
  title: { text: string; lang: UiLanguage };
  subtitle?: { text: string; lang: UiLanguage };
  onBack: () => void;
  /** Opens the word a question is about; the quiz waits. */
  onWord: (id: string) => void;
}) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  const count = (value: number) => formatCount(value, language);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const options = useRef<HTMLDivElement>(null);
  // As on the phones, the next step comes into view: the button after choosing, the explanation
  // after checking. A new question starts at the top. A double tap must not press what comes under
  // the finger then.
  const startAtTop = () => {
    ignoreSecondTap();
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => heading.current?.focus());
  };
  const [round, setRound] = useState(Math.random);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [complete, setComplete] = useState(false);
  const total = questions.length;
  const question = questions[Math.min(index, total - 1)]!;
  const correct = choice !== null && gradePracticeAnswer(question, choice) === true;
  const answered = complete ? total : index + (checked ? 1 : 0);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  usePageTitle(name, language);
  const restart = () => {
    setRound(Math.random());
    setIndex(0);
    setChoice(null);
    setChecked(false);
    setScore(0);
    setComplete(false);
    startAtTop();
  };
  const choose = (id: string) => {
    ignoreSecondTap();
    setChoice(id);
    actions.current?.scrollIntoView({ block: 'nearest', behavior: calmScroll() });
  };
  const check = () => {
    if (!choice || checked) return;
    ignoreSecondTap();
    setChecked(true);
    if (correct) setScore((value) => value + 1);
    requestAnimationFrame(() => {
      feedback.current?.focus({ preventScroll: true });
      showExplanation();
    });
  };
  /**
   * The buttons under the explanation come into view, but the right answer above it stays there. On
   * a screen that is too small for both, at least the explanation begins on it.
   */
  const showExplanation = () => {
    const edge = (element: Element | null | undefined) => element!.getBoundingClientRect();
    const room = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
    const top = edge(document.querySelector('.quiz-bar')).bottom + 8;
    const bottom = window.innerHeight - room;
    const down = Math.min(
      edge(actions.current).bottom - bottom,
      edge(options.current?.querySelector('.correct')).top - top,
    );
    const least = edge(feedback.current).top + 96 - bottom;
    window.scrollBy({ top: Math.max(down, least, 0), behavior: 'instant' });
  };
  const next = () => {
    if (index === total - 1) setComplete(true);
    else {
      setIndex((value) => value + 1);
      setChoice(null);
      setChecked(false);
    }
    startAtTop();
  };
  return (
    <section className="practice-card ui" {...interfaceText(language)} aria-label={name}>
      <div className="quiz">
        <header className="practice-header">
          <Sparkles size={22} className="spark" aria-hidden="true" />
          <div className="practice-title">
            <h2 {...interfaceText(title.lang)}>{urdu(title.text)}</h2>
            {subtitle && <p lang={subtitle.lang}>{subtitle.text}</p>}
          </div>
        </header>
        {!complete && (
          <p className="practice-count">
            {`${ui.question} ${count(index + 1)} ${ui.of} ${count(total)}`}
          </p>
        )}
        <div
          className="practice-progress"
          role="progressbar"
          aria-label={ui.practice}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
        >
          {questions.map((item, itemIndex) => (
            <span key={item.id} className={itemIndex < answered ? 'done' : undefined} />
          ))}
        </div>
        {complete ? (
          <div className="practice-complete" role="status">
            <h3 ref={heading} tabIndex={-1}>
              {ui.practiceComplete}
            </h3>
            <p>{`${ui.practiceScore}: ${count(score)} / ${count(total)}`}</p>
            <div className="practice-complete-actions">
              <button type="button" className="action" onClick={restart}>
                {ui.restartPractice}
              </button>
              <button type="button" className="action quiet" onClick={onBack}>
                {ui.back}
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 ref={heading} tabIndex={-1} className="practice-prompt" lang="ur" dir="rtl">
              {urdu(question.promptUrdu)}
            </h3>
            <QuestionAyah question={question} language={language} quranFont={quranFont} />
            <div
              ref={options}
              className={`practice-options ${question.options.length === 4 ? 'four' : question.options.some(isLong) ? 'long' : ''}`}
              role="group"
              aria-label={ui.chooseAnswer}
            >
              {shownOptions(question, round).map((option) => {
                const chosen = choice === option.id;
                const right = checked && option.id === question.correctOptionId;
                const wrong = checked && chosen && !right;
                return (
                  <button
                    type="button"
                    key={`${question.id}-${option.id}`}
                    disabled={checked}
                    data-answer={option.id}
                    aria-pressed={chosen}
                    lang={option.language}
                    dir="rtl"
                    className={[
                      'practice-option',
                      chosen && 'selected',
                      right && 'correct',
                      wrong && 'incorrect',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => choose(option.id)}
                  >
                    {option.language === 'ar' ? (
                      <span className="arabic" translate="no">
                        {practiceOptionText(option, quranFont)}
                      </span>
                    ) : (
                      <span>{urdu(option.text)}</span>
                    )}
                    {right && <Check size={22} aria-hidden="true" />}
                    {wrong && <X size={22} aria-hidden="true" />}
                    {(right || wrong) && (
                      <span className="sr-only" lang={language}>
                        {`، ${right ? ui.correctOption : ui.incorrectOption}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {checked && (
              <div
                ref={feedback}
                tabIndex={-1}
                className={`practice-feedback ${correct ? 'correct' : 'retry'}`}
                role="status"
              >
                <strong>{correct ? ui.correctAnswer : ui.tryAgainAnswer}</strong>
                <p lang="ur" dir="rtl">
                  {urdu(question.explanationUrdu)}
                </p>
              </div>
            )}
            <div className="practice-actions" ref={actions}>
              {!checked ? (
                <button type="button" className="action" disabled={!choice} onClick={check}>
                  {ui.checkAnswer}
                </button>
              ) : (
                <>
                  <button type="button" className="action" onClick={next}>
                    {index === total - 1 ? ui.seeResult : ui.nextQuestion}
                  </button>
                  {question.wordId && (
                    <button
                      type="button"
                      className="action quiet"
                      onClick={() => onWord(question.wordId!)}
                    >
                      {ui.wordStudy}
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** "Try again". It disappears while loading, so the focus moves to the page before it is lost. */
function RetryButton({ language, onRetry }: { language: UiLanguage; onRetry: () => void }) {
  return (
    <button
      type="button"
      className="action"
      onClick={() => {
        document.getElementById('main')?.focus({ preventScroll: true });
        onRetry();
      }}
    >
      {getUiStrings(language).retry}
    </button>
  );
}

/** What every page shows while its content loads, and when it could not be loaded. */
export function LoadState({
  language,
  error,
  onRetry,
}: {
  language: UiLanguage;
  error: LoadError | null;
  onRetry: () => void;
}) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  return (
    <div className="load-state ui" {...interfaceText(language)} role="status" aria-live="polite">
      {error ? (
        <>
          <h2>{urdu(ui.loadError)}</h2>
          <p>{urdu(error === 'server' ? ui.serverHint : ui.connectionHint)}</p>
          <RetryButton language={language} onRetry={onRetry} />
        </>
      ) : (
        <>
          <div className="loading-line" />
          <h2>{urdu(ui.loading)}</h2>
        </>
      )}
    </div>
  );
}

function PracticeQuiz({
  filter,
  topic,
  language,
  quranFont,
  onBack,
  onWord,
}: {
  filter: PracticeFilter;
  topic: GrammarTopicSummary | undefined;
  language: UiLanguage;
  quranFont: ReadingFont;
  onBack: () => void;
  onWord: (id: string) => void;
}) {
  const ui = getUiStrings(language);
  const { data, error, retry } = usePractice(filter);
  if (!data) return <LoadState language={language} error={error} onRetry={retry} />;
  const names =
    'set' in filter
      ? {
          name: ui.quickPractice,
          title: { text: ui.quickPractice, lang: language },
          subtitle: { text: ui.practiceDescription, lang: language },
        }
      : topic
        ? {
            name: language === 'ur' ? topic.titleUrdu : topic.titleEnglish,
            title: { text: topic.titleUrdu, lang: 'ur' as const },
            subtitle: { text: topic.titleEnglish, lang: 'en' as const },
          }
        : { name: ui.practice, title: { text: ui.practice, lang: language } };
  return (
    <QuizRunner
      questions={data}
      language={language}
      {...names}
      onBack={onBack}
      onWord={onWord}
      quranFont={quranFont}
    />
  );
}

/**
 * Practice Grammar view: searchable topic list, Al-Fatihah quick practice and the quiz runner
 * for the selected topic. The selection lives in the app so the topic dialog can open a quiz.
 */
export function PracticeGrammar({
  language,
  quranFont,
  selection,
  onSelect,
  onOpenTopic,
  onOpenWord,
  reviews,
}: {
  language: UiLanguage;
  quranFont: ReadingFont;
  selection: PracticeFilter | null;
  onSelect: (filter: PracticeFilter | null) => void;
  onOpenTopic: (id: string, trigger: HTMLElement) => void;
  onOpenWord: (id: string) => void;
  reviews: TopicReviews;
}) {
  const ui = getUiStrings(language);
  const urdu = useUrduText();
  const count = (value: number) => formatCount(value, language);
  const { data: topics, error, retry } = useTopics();
  const [query, setQuery] = useState('');
  const view = useRef<HTMLElement>(null);
  const lastSelection = useRef<string | null>(null);
  const selectionKey = !selection ? null : 'set' in selection ? 'fatihah' : selection.topicId;
  // Urdu, Arabic, Roman Urdu ("muraqab e izafi") or English, best matches first.
  const searching = normalizeText(query) !== '';
  const shown = useMemo(
    () => (topics && searching ? searchTopics(topics, query) : topics),
    [topics, query, searching],
  );
  /** " · 3 / 41": how many are shown. */
  const topicCount = () => {
    if (!topics || !shown) return '';
    const some = shown.length < topics.length ? `${count(shown.length)} / ` : '';
    return `${ui.separator}${some}${count(topics.length)}`;
  };
  const Forward = language === 'ur' ? ChevronLeft : ChevronRight;

  useEffect(() => {
    // Back to the list: return focus to the entry that opened the quiz. (After the quiz of a topic
    // in Study the reader comes here later, and has the focus on the tab.)
    const previous = lastSelection.current;
    lastSelection.current = selectionKey;
    if (selectionKey || !previous) return;
    requestAnimationFrame(() => {
      const list = view.current;
      // Nothing has the focus. (Safari gives it to what is around a clicked button.)
      if (!list || !document.activeElement?.contains(list)) return;
      list
        .querySelector<HTMLButtonElement>(`[data-practice="${previous}"]`)
        ?.focus({ preventScroll: true });
    });
  }, [selectionKey]);

  if (selection)
    return (
      <section className="practice-view quiz-view" aria-label={ui.practiceGrammar}>
        <header className="quiz-bar ui" {...interfaceText(language)}>
          <BackButton language={language} onBack={() => onSelect(null)} />
          <h1>{ui.practiceGrammar}</h1>
        </header>
        <PracticeQuiz
          key={selectionKey}
          filter={selection}
          topic={
            'topicId' in selection ? topics?.find((t) => t.id === selection.topicId) : undefined
          }
          language={language}
          quranFont={quranFont}
          onBack={() => onSelect(null)}
          onWord={onOpenWord}
        />
      </section>
    );

  return (
    <section
      ref={view}
      className="practice-view ui"
      {...interfaceText(language)}
      aria-label={ui.practiceGrammar}
    >
      <h1 className="page-title">{ui.practiceGrammar}</h1>
      <p className="page-lead">{ui.practiceGrammarDescription}</p>
      <button
        type="button"
        className="quick-practice"
        data-practice="fatihah"
        onClick={() => onSelect({ set: 'fatihah' })}
      >
        <Sparkles size={24} className="spark" aria-hidden="true" />
        <span className="quick-practice-copy">
          <strong>{ui.quickPractice}</strong>
          <small>{ui.practiceDescription}</small>
        </span>
        <Forward size={22} aria-hidden="true" />
      </button>
      <div className="topic-tools">
        <h2 className="topic-list-heading">
          <span>{`${ui.allTopics}${topicCount()}`}</span>{' '}
          {topics && <ReviewProgress topics={topics} language={language} reviews={reviews} />}
        </h2>
        <SearchField
          language={language}
          label={ui.searchTopics}
          placeholder={ui.searchTopicsHint}
          enterKeyHint="search"
          value={query}
          onChange={setQuery}
          // The list has changed while typing. On a touch screen the keyboard still covers it.
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !prefersSearchFocus()) event.currentTarget.blur();
          }}
        />
      </div>
      <p className={shown?.length === 0 ? 'topic-empty' : 'sr-only'} role="status">
        {shown?.length === 0
          ? ui.noTopics
          : searching && shown
            ? `${count(shown.length)} ${shown.length === 1 ? ui.match : ui.matches}`
            : ''}
      </p>
      {!shown ? (
        <LoadState language={language} error={error} onRetry={retry} />
      ) : (
        <ul className="topic-list" aria-label={ui.grammarTopics} hidden={shown.length === 0}>
          {shown.map((topic) => (
            <li
              key={topic.id}
              id={`topic-${topic.id}`}
              className="topic-item"
              data-topic={topic.id}
            >
              {/* The card starts a quiz, and its foot says so. */}
              <button
                type="button"
                className="topic-start"
                data-practice={topic.id}
                onClick={() => onSelect({ topicId: topic.id })}
              >
                <span className="topic-card-text">
                  <strong lang="ur" dir="rtl">
                    {urdu(topic.titleUrdu)}
                  </strong>
                  <span className="topic-english" lang="en">
                    {topic.titleEnglish}
                  </span>
                  <span className="topic-summary" lang="ur" dir="rtl">
                    {urdu(topic.summaryUrdu)}
                  </span>
                  <ReviewedBadge topicId={topic.id} language={language} reviews={reviews} />
                </span>
                <span className="topic-meta">
                  <Sparkles size={18} className="spark" aria-hidden="true" />
                  <span>
                    {`${ui.practice}${ui.separator}${count(topic.questionCount)} ${ui.topicQuestions}`}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="topic-open"
                aria-haspopup="dialog"
                aria-label={`${ui.openTopic}: ${language === 'ur' ? topic.titleUrdu : topic.titleEnglish}`}
                onClick={(event) => onOpenTopic(topic.id, event.currentTarget)}
              >
                <span>{ui.openTopic}</span>
                <Forward size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
