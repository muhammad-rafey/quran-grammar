import { joinIndoPak } from './grammar/resolve';
import type { PracticeQuestionKind } from './grammar/types';
import { stableHash } from './stable-hash';

export interface PracticeOption {
  readonly id: string;
  readonly text: string;
  readonly language: 'ar' | 'ur';
  /**
   * Display only, added when content is read (not stored): the IndoPak text of an Arabic option
   * that is a Quranic word occurrence (its id is the word id and its text the word's Uthmani
   * `arabic`). See `resolveOptionIndoPak` and `practiceOptionText`.
   */
  readonly textIndoPak?: string;
}

/** An ayah and the word in it that a question asks about, in both orthographies. */
export interface QuestionAyah {
  readonly wordArabic: string;
  readonly wordArabicIndoPak: string;
  readonly ayahArabic: string;
  readonly ayahArabicIndoPak: string;
}

export interface PracticeQuestion {
  readonly id: string;
  readonly promptUrdu: string;
  readonly options: readonly PracticeOption[];
  readonly correctOptionId: string;
  readonly explanationUrdu: string;
  /** Quranic word occurrence the question is about; null when it is not about one word. */
  readonly wordId: string | null;
  /** Grammar topic (Rule.id) the question practises; null for the Al-Fatihah set. */
  readonly topicId: string | null;
  readonly kind: PracticeQuestionKind;
  /** Display only, added when content is read (not stored): see `withQuestionAyah`. */
  readonly ayah?: QuestionAyah;
}

export type PracticeAnswers = Readonly<Record<string, string>>;

export interface PracticeProgress {
  readonly answered: number;
  readonly total: number;
  readonly correct: number;
  readonly complete: boolean;
}

/**
 * An option as repositories return it: an Arabic option that is the given word occurrence (same
 * Uthmani text; the caller passes the word whose id equals the option id) gets the word's IndoPak
 * text. Every repository (bundled, SQL, mobile) shapes options here, so key order is identical.
 */
export function toResolvedOption(
  option: Pick<PracticeOption, 'id' | 'text' | 'language'>,
  word: { readonly arabic: string; readonly arabicIndoPak?: string | null } | null | undefined,
): PracticeOption {
  const textIndoPak =
    option.language === 'ar' && word && word.arabic === option.text ? word.arabicIndoPak : null;
  return textIndoPak
    ? { id: option.id, text: option.text, language: option.language, textIndoPak }
    : { id: option.id, text: option.text, language: option.language };
}

/** The ayah in which a word stands: «2:255» for «2:255:7». */
export const ayahOfWord = (wordId: string) => wordId.slice(0, wordId.lastIndexOf(':'));

/**
 * A question about a word («why is it in the accusative?») with the word's ayah, because the answer
 * depends on it. Not where the word itself is the answer: the ayah would give it away. The caller
 * passes the words of that ayah in their order; every repository shapes questions here.
 */
export function withQuestionAyah(
  question: PracticeQuestion,
  ayahWords: readonly {
    readonly id: string;
    readonly arabic: string;
    readonly arabicIndoPak?: string | null;
  }[],
): PracticeQuestion {
  const word = ayahWords.find((entry) => entry.id === question.wordId);
  if (question.kind !== 'concept' || !word) return question;
  return {
    ...question,
    ayah: {
      wordArabic: word.arabic,
      wordArabicIndoPak: word.arabicIndoPak ?? '',
      ayahArabic: ayahWords.map((entry) => entry.arabic).join(' '),
      ayahArabicIndoPak: joinIndoPak(ayahWords.map((entry) => entry.arabicIndoPak)),
    },
  };
}

/**
 * The options in the order in which a quiz shows them. Their order in the content would give the
 * answer away: where a question asks for the rule of a word, the right one is nearly always last.
 * `round` is a random number for each time that the questions are practised.
 */
export function shownOptions(
  { id, options }: PracticeQuestion,
  round: number,
): readonly PracticeOption[] {
  // The option comes first in the text: hashes of texts that differ only at the end are close.
  const rank = (option: PracticeOption) => stableHash(`${option.id}|${id}|${round}`);
  return [...options].sort((a, b) => rank(a) - rank(b));
}

/** Invalid option IDs are not counted as attempts or silently marked incorrect. */
export function gradePracticeAnswer(question: PracticeQuestion, optionId: string): boolean | null {
  if (!question.options.some((option) => option.id === optionId)) return null;
  return optionId === question.correctOptionId;
}

/** Derive progress from answer IDs without mutating UI state or storing personal data. */
export function getPracticeProgress(
  questions: readonly PracticeQuestion[],
  answers: PracticeAnswers,
): PracticeProgress {
  let answered = 0;
  let correct = 0;
  for (const question of questions) {
    if (!Object.hasOwn(answers, question.id)) continue;
    const result = gradePracticeAnswer(question, answers[question.id]);
    if (result === null) continue;
    answered += 1;
    if (result) correct += 1;
  }
  return {
    answered,
    total: questions.length,
    correct,
    complete: questions.length > 0 && answered === questions.length,
  };
}
