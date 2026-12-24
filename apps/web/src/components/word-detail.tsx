import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import {
  drawnSigns,
  formatCount,
  getSurahTitle,
  getUiStrings,
  headword,
  isUrduRemark,
  quranForm,
  quranText,
  translationText,
  type ReadingFont,
  type StudyData,
  type UiLanguage,
  type Word,
} from '@quran-grammar/core';
import { useLeftAt } from '../left-at';
import type { WordPlace } from '../practice-history';
import { useUrduText } from '../urdu-text';
import { useKeptPlace } from '../use-kept-place';
import { scrollerOf, SheetHead } from './modal';
import { BackButton } from './practice';
import { pauseSignRoom, WordGap } from './reading';

/** Words with the same root shown before "Show all". */
const relatedPreview = 24;

interface Props {
  word: Word;
  study: StudyData;
  language: UiLanguage;
  /** The selected Quran font: IndoPak fonts show whole words in the IndoPak text. */
  quranFont: ReadingFont;
  /** Selected Urdu translation (Settings), under the word's ayah in the sheet. */
  translationId: string;
  onSelect: (id: string) => void;
  /**
   * Opens the grammar topic dialog for a rule; the button is passed back for focus return, and
   * `place` for the way back from an example in the topic.
   */
  onTopic: (ruleId: string, trigger: HTMLElement, place: WordPlace) => void;
  /** The page is on screen, although a topic may cover it. */
  shown: boolean;
  /** On the way back: the word, and how far its page was scrolled. */
  place: RefObject<WordPlace | null>;
  /** Only in the sheet of small screens, which covers the ayah: the word is then shown in it. */
  onClose?: () => void;
  /** Only in the panel: back to the topic or the quiz that has shown this word. */
  onBack?: () => void;
}

/**
 * A word's page, in the same order as in the phone apps. Fields without a source are empty in the
 * data and are left out here.
 */
export function WordDetail({
  word,
  study,
  language,
  quranFont,
  translationId,
  onSelect,
  onTopic,
  shown,
  place,
  onClose,
  onBack,
}: Props) {
  const strings = getUiStrings(language);
  const urdu = useUrduText();
  const interfaceText = { lang: language, dir: language === 'ur' ? 'rtl' : 'ltr' } as const;
  const count = (value: number) => formatCount(value, language);
  const [segment, setSegment] = useState(0);
  const [showAllRelated, setShowAllRelated] = useState(false);
  const [titleHidden, setTitleHidden] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const relatedList = useRef<HTMLDivElement>(null);
  // Another word starts at the top, with its first part.
  const [shownWord, setShownWord] = useState(word.id);
  if (shownWord !== word.id) {
    setShownWord(word.id);
    setSegment(0);
    setShowAllRelated(false);
  }
  /** The word whose page is open; null while there is none. */
  const openWord = useRef<string | null>(null);
  const leaving = useRef(false);
  const scroller = () => scrollerOf(scroll.current!, '.sheet-content');
  useLeftAt('word', () => (shown ? { id: word.id, top: scroller().scrollTop } : null));
  useKeptPlace(scroll, { sheet: '.sheet-content', parts: '.detail-card > *', open: shown });
  // No layout effect: in a sheet that is not open yet nothing scrolls, and Chrome would open it
  // where the last word was left. (Effects also run when Settings or a quiz has covered the page:
  // the word stays where it was read.)
  useEffect(() => {
    const before = openWord.current;
    openWord.current = shown ? word.id : null;
    if (!shown) return;
    if (before !== word.id) {
      const page = scroller();
      // In a sheet that has just been opened, Safari keeps the old place after scrollTo(0, 0), and
      // forgets any other scrollTop.
      page.scrollTop = 0;
      page.scrollTo(0, place.current?.id === word.id ? place.current.top : 0);
      if (leaving.current) title.current?.focus({ preventScroll: true });
      leaving.current = false;
    }
    place.current = null;
  }, [word.id, shown, place]);
  /** A word chosen on this page: its button goes away, so the focus moves to the new title. */
  const open = (id: string) => {
    leaving.current = true;
    onSelect(id);
  };
  /** The word reached with "Next" or "Previous", where the focus stays: it is announced. */
  const [announced, setAnnounced] = useState('');
  const index = study.words.findIndex((entry) => entry.id === word.id);
  const text = quranText(word, quranFont);
  const root = word.root ? study.roots[word.root] : null;
  const verb = study.verbForms[word.id];
  const part = word.segments[segment] ?? word.segments[0];
  const rules = word.ruleIds
    .map((id) => study.rules.find((rule) => rule.id === id))
    .filter((rule) => !!rule);
  const related = word.root
    ? study.words.filter((entry) => entry.root === word.root && entry.id !== word.id)
    : [];
  // The bar shows the word itself while its heading is scrolled out of view. (Behind Settings the
  // panel has no height, and nothing of it is in view.) An observer reports changes only: a sheet
  // that opens where it was left needs a new one.
  useEffect(() => {
    if (!shown || !title.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) =>
      setTitleHidden(!entry!.isIntersecting && entry!.boundingClientRect.height > 0),
    );
    observer.observe(title.current);
    return () => {
      observer.disconnect();
      setTitleHidden(false);
    };
  }, [shown]);

  const heading = (label: string) => (
    <h3 className="ui" {...interfaceText}>
      {label}
    </h3>
  );
  const step = (offset: 1 | -1) => {
    const label = offset === 1 ? strings.next : strings.previous;
    // Quranic words run from right to left: the left arrow key goes to the next one.
    const [key, arrow] = offset === 1 ? ['ArrowLeft', '←'] : ['ArrowRight', '→'];
    const target = study.words[index + offset];
    return (
      <button
        type="button"
        className="action quiet"
        aria-label={`${label} ${strings.word.toLowerCase()}`}
        aria-keyshortcuts={key}
        title={`${label} (${arrow})`}
        // Not `disabled`, which would take the focus from the button at the last word.
        aria-disabled={!target}
        onClick={() => {
          if (!target) return;
          setAnnounced(target.id);
          onSelect(target.id);
        }}
      >
        {label}
      </button>
    );
  };

  const location = `${strings.ayah} ${count(word.ayah)}${strings.separator}${strings.word} ${count(word.position)}`;
  const topline = (
    <header className={`detail-topline ui ${titleHidden ? 'scrolled' : ''}`} {...interfaceText}>
      {onBack && <BackButton language={language} onBack={onBack} />}
      <span className="word-location">{location}</span>
      <span className="sr-only" role="status">
        {announced === word.id && (
          <>
            <span>{`${location}${strings.separator}`}</span>
            <span lang="ur">{[text, word.meaningUrdu].filter(Boolean).join('، ')}</span>
          </>
        )}
      </span>
      <span className="detail-mini" aria-hidden="true">
        <span
          className="arabic"
          lang="ar"
          translate="no"
          dir="rtl"
          style={pauseSignRoom(text, quranFont)}
        >
          {text}
        </span>
      </span>
      {onClose && (
        <button
          type="button"
          className="round-button close-detail"
          aria-label={strings.close}
          title={strings.close}
          onClick={onClose}
        >
          <X size={22} aria-hidden="true" />
        </button>
      )}
    </header>
  );
  return (
    <>
      {onClose ? <SheetHead onClose={onClose}>{topline}</SheetHead> : topline}
      <div className="detail-scroll" ref={scroll} dir="rtl" lang="ur">
        <section className="detail-card detail-heading">
          <h2
            id="detail-title"
            ref={title}
            tabIndex={-1}
            className="arabic"
            lang="ar"
            translate="no"
          >
            {text}
          </h2>
          {word.meaningUrdu && <p className="detail-translation">{urdu(word.meaningUrdu)}</p>}
          <span className={`pos-badge ${word.pos}`}>{urdu(word.posUrdu)}</span>
        </section>
        {onClose && (
          <WordInAyah
            word={word}
            study={study}
            quranFont={quranFont}
            translationId={translationId}
            onSelect={open}
          >
            {heading(strings.wordInAyah)}
            <p className="muted-note ui" {...interfaceText}>
              {`${getSurahTitle(study.surah.number, language)}${strings.separator}${strings.ayah} ${count(word.ayah)}`}
            </p>
          </WordInAyah>
        )}
        <section className="detail-card root-section">
          {heading(strings.rootMeaning)}
          {word.root ? (
            <p className="root-letters arabic" lang="ar" translate="no">
              {quranForm(word.root, quranFont)}
            </p>
          ) : (
            <p className="muted-note ui" {...interfaceText}>
              {strings.noRoot}
            </p>
          )}
          {root && (root.meaningUrdu || root.noteUrdu) ? (
            <div className="root-meaning">
              {root.meaningUrdu && <p>{urdu(root.meaningUrdu)}</p>}
              {root.noteUrdu && <p className="muted-note">{urdu(root.noteUrdu)}</p>}
            </div>
          ) : null}
          {word.lemma && (
            <>
              <span className="field-label ui" {...interfaceText}>
                {strings.headword}
              </span>
              <p className="lemma arabic" lang="ar" translate="no">
                {quranForm(headword(word.lemma), quranFont)}
              </p>
            </>
          )}
          {word.dictionaryUrdu && <p className="dictionary-note">{urdu(word.dictionaryUrdu)}</p>}
        </section>
        {verb && (
          <section className="detail-card verb-section" aria-label={strings.verbForm}>
            {heading(strings.verbForm)}
            {verb.baabUrdu && <h4 className="baab-title">{urdu(verb.baabUrdu)}</h4>}
            {verb.formUrdu && <p className="muted-note">{urdu(verb.formUrdu)}</p>}
            <dl className="verb-paradigm">
              {(['past', 'present', 'pattern'] as const).map(
                (form) =>
                  verb[form] && (
                    <div key={form} className={form}>
                      <dt className="ui" {...interfaceText}>
                        {strings[form]}
                      </dt>
                      {isUrduRemark(verb[form]) ? (
                        <dd className="verb-remark">{urdu(verb[form])}</dd>
                      ) : (
                        <dd className="arabic" lang="ar" translate="no">
                          {quranForm(verb[form], quranFont)}
                        </dd>
                      )}
                    </div>
                  ),
              )}
            </dl>
            {verb.noteUrdu && <p>{urdu(verb.noteUrdu)}</p>}
          </section>
        )}
        {part && (
          <section className="detail-card">
            {heading(strings.segments)}
            <div className="segments">
              {word.segments.map((entry, entryIndex) => (
                <button
                  type="button"
                  key={`${word.id}-${entryIndex}`}
                  data-segment={entryIndex}
                  className={entry === part ? 'active' : ''}
                  aria-pressed={entry === part}
                  aria-label={`${entry.arabic}، ${entry.roleUrdu}`}
                  onClick={() => setSegment(entryIndex)}
                >
                  {/* Corpus segments split the Uthmani word; there is no IndoPak segmentation. */}
                  <span className="arabic" lang="ar" translate="no">
                    {drawnSigns(entry.arabic, quranFont)}
                  </span>
                </button>
              ))}
            </div>
            {/* A new element for each word: only another part of the same word is announced. */}
            <p key={word.id} className="segment-explanation" role="status">
              <strong>{urdu(part.roleUrdu)}</strong>
              {part.meaningUrdu && <span>{urdu(part.meaningUrdu)}</span>}
            </p>
          </section>
        )}
        {word.morphologyUrdu && (
          <section className="detail-card">
            {heading(strings.morphology)}
            <p>{urdu(word.morphologyUrdu)}</p>
          </section>
        )}
        {word.syntaxUrdu && (
          <section className="detail-card">
            {heading(strings.syntax)}
            <p>{urdu(word.syntaxUrdu)}</p>
          </section>
        )}
        {rules.length > 0 && (
          <section className="detail-card">
            {heading(strings.rules)}
            <ul className="grammar-rules">
              {rules.map((rule) => (
                <li key={`${word.id}-${rule.id}`}>
                  <button
                    type="button"
                    className="grammar-rule"
                    data-rule={rule.id}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      const { scrollTop: top } = scroller();
                      onTopic(rule.id, event.currentTarget, { id: word.id, top });
                    }}
                  >
                    <span>{urdu(rule.titleUrdu)}</span>
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {related.length > 0 && (
          <section className="detail-card">
            {heading(`${strings.relatedWords}${strings.separator}${count(related.length)}`)}
            <div className="related-words" ref={relatedList}>
              {(showAllRelated ? related : related.slice(0, relatedPreview)).map((entry) => (
                <button
                  type="button"
                  key={entry.id}
                  onClick={() => open(entry.id)}
                  data-related-word={entry.id}
                >
                  <span className="arabic" lang="ar" translate="no">
                    {quranText(entry, quranFont)}
                  </span>
                  <small className="ui" {...interfaceText}>
                    {`${strings.ayah} ${count(entry.ayah)}`}
                  </small>
                </button>
              ))}
            </div>
            {/* Common roots (أ ل ه: 289 words in Al-Baqarah) start with a short list. */}
            {!showAllRelated && related.length > relatedPreview && (
              <button
                type="button"
                className="action quiet show-all ui"
                {...interfaceText}
                onClick={() => {
                  setShowAllRelated(true);
                  // This button disappears: go on at the first word that it adds.
                  requestAnimationFrame(() => {
                    const added = relatedList.current?.children[relatedPreview];
                    (added as HTMLElement | undefined)?.focus({ preventScroll: true });
                  });
                }}
              >
                {`${strings.showAll}${strings.separator}${count(related.length)}`}
              </button>
            )}
          </section>
        )}
      </div>
      <footer className="detail-navigation ui" {...interfaceText}>
        {step(-1)}
        <span>{`${count(index + 1)} / ${count(study.words.length)}`}</span>
        {step(1)}
      </footer>
    </>
  );
}

/** The word's ayah, in which every other word can be opened, and its translation. */
function WordInAyah({
  word,
  study,
  quranFont,
  translationId,
  onSelect,
  children,
}: Pick<Props, 'word' | 'study' | 'quranFont' | 'translationId' | 'onSelect'> & {
  children: ReactNode;
}) {
  const words = study.words.filter((entry) => entry.ayah === word.ayah);
  const ayah = study.ayahs.find((entry) => entry.number === word.ayah);
  const translation = translationText(ayah?.translations, translationId);
  const urdu = useUrduText();
  return (
    <section className="detail-card word-context">
      {children}
      <p className="context-ayah arabic" lang="ar" translate="no" dir="rtl">
        {words.map((entry, index) => (
          <Fragment key={entry.id}>
            {index > 0 && <WordGap font={quranFont} />}
            {entry.id === word.id ? (
              <span
                className="plain-word selected"
                aria-current="true"
                style={pauseSignRoom(quranText(entry, quranFont), quranFont)}
              >
                {quranText(entry, quranFont)}
              </span>
            ) : (
              <button
                type="button"
                className="plain-word"
                data-context-word={entry.id}
                style={pauseSignRoom(quranText(entry, quranFont), quranFont)}
                onClick={() => onSelect(entry.id)}
              >
                {quranText(entry, quranFont)}
              </button>
            )}
          </Fragment>
        ))}
      </p>
      {translation && <p className="context-translation">{urdu(translation)}</p>}
    </section>
  );
}
