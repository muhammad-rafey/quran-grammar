import {
  englishTarget,
  romanQuery,
  romanTarget,
  scoreEnglish,
  scoreRoman,
  type EnglishTarget,
  type RomanQuery,
  type RomanScore,
  type RomanTarget,
} from './roman';
import { editDistance } from './edit-distance';
import { arabicWords, normalizeText, withoutArticle } from './search';

/** The fields the topic search reads; GrammarTopicSummary and GrammarTopicRecord both fit. */
export interface SearchableTopic {
  readonly id: string;
  readonly titleUrdu: string;
  readonly titleEnglish: string;
  readonly summaryUrdu?: string;
}

/** Urdu and Arabic words as one spelling: the many forms of the letter ha count as the same. */
const plainText = (value: string) => normalizeText(value).replace(/[ةۃہھۂ]/g, 'ه');

/** Urdu words that join others and mean nothing in a search («مبتدا اور خبر»), as `titleWords`. */
const joiners = new Set(['اور', 'كا', 'كي']);

/**
 * The words of a title or a query in Urdu or Arabic script, without the article, hamza and doubled
 * letters: «المبتدأ» is «مبتدا», «استثناء» is «استثنا» and «تمییز» is «تمیز».
 */
const titleWords = (value: string): string[] =>
  arabicWords(value).map((word) => withoutArticle(word).replace(/(.)\1+/g, '$1'));

interface Prepared {
  readonly title: string;
  readonly words: readonly string[];
  readonly all: string;
  readonly roman: RomanTarget;
  readonly summary: RomanTarget;
  readonly english: EnglishTarget;
}

const prepared = new WeakMap<SearchableTopic, Prepared>();
function prepare(topic: SearchableTopic): Prepared {
  let entry = prepared.get(topic);
  if (!entry) {
    entry = {
      title: plainText(topic.titleUrdu),
      words: titleWords(topic.titleUrdu),
      all: plainText(
        [topic.id, topic.titleUrdu, topic.titleEnglish, topic.summaryUrdu ?? ''].join(' '),
      ),
      roman: romanTarget(topic.titleUrdu),
      summary: romanTarget(topic.summaryUrdu ?? ''),
      english: englishTarget(topic.titleEnglish, topic.id.replaceAll('-', ' ')),
    };
    prepared.set(topic, entry);
  }
  return entry;
}

/** Matches of single words in Urdu or Arabic script, in any order, rank with Roman typos. */
const wordsTier = 3;
/** Summary-only matches rank after every title match. */
const summaryTier = 4;

/**
 * How well words typed in Urdu or Arabic script meet the words of a title, in any order: a whole
 * word, its start (still being typed), or one typo from 5 letters on. Every word must meet one.
 */
function scoreWords(typed: readonly string[], title: readonly string[]): RomanScore | undefined {
  let distance = 0;
  for (const word of typed) {
    const typos = word.length >= 5 ? 1 : 0;
    const best = Math.min(
      ...title.map((other) => {
        if (other === word) return 0;
        if (word.length >= 2 && other.startsWith(word)) return 0.5;
        return typos && editDistance(word, other, typos) <= typos ? 1 : Number.POSITIVE_INFINITY;
      }),
    );
    if (best === Number.POSITIVE_INFINITY) return undefined;
    distance += best;
  }
  return { tier: wordsTier, distance };
}

function summaryWords(query: RomanQuery): boolean {
  return query.required.every((variants) => variants.every((variant) => variant.length >= 3));
}

function better(a: RomanScore, b: RomanScore | undefined): boolean {
  return !b || a.tier < b.tier || (a.tier === b.tier && a.distance < b.distance);
}

/**
 * Grammar topic search for the Practice Grammar lists. Urdu or Arabic script matches the Urdu
 * title, English title and summary as typed (diacritics and letter variants ignored), or the words
 * of the Urdu title in any order («صفت موصوف»). A Latin query matches the Urdu title in Roman Urdu
 * ("muraqab e izafi" → مرکبِ اضافی, see roman.ts), the English title in plain English
 * ("possessive", "past tense") and, below those, words of the Urdu summary. Results rank exact
 * title > title prefix > substring > typo > summary only, then fewer typos, then the topics' own
 * order; a one-word title that is the word typed comes first. An empty query returns every topic.
 */
export function searchTopics<T extends SearchableTopic>(topics: readonly T[], query: string): T[] {
  const needle = plainText(query);
  if (!needle) return [...topics];
  const roman = romanQuery(query);
  const all = roman ? [] : titleWords(query);
  const meaningful = all.filter((word) => word.length > 1 && !joiners.has(word));
  const typed = meaningful.length ? meaningful : all;
  // One or two consonants are in many words («لا» for "law"): the English word typed comes first.
  const short = roman?.joined.every((skeleton) => skeleton.length <= 2);
  const scored: { topic: T; score: RomanScore; index: number }[] = [];
  topics.forEach((topic, index) => {
    const entry = prepare(topic);
    let best: RomanScore | undefined;
    const offer = (score: RomanScore | undefined) => {
      if (score && better(score, best)) best = score;
    };
    if (entry.title === needle) offer({ tier: 0, distance: 0 });
    else if (entry.title.startsWith(needle)) offer({ tier: 1, distance: 0 });
    else if (entry.title.includes(needle)) offer({ tier: 2, distance: 0 });
    else if (entry.all.includes(needle)) offer({ tier: summaryTier, distance: 0 });
    if (typed.length) offer(scoreWords(typed, entry.words));
    if (roman) {
      const score = scoreRoman(roman, entry.roman);
      // The topic named by the one word typed comes before titles that contain it among others:
      // "fail" also meets every title with فعل, which has the same consonants as فاعل. It must be
      // the whole title: "dual" also meets بدل, whose first letter can be a particle (بِ).
      const named =
        score?.tier === 0 &&
        !/\s/.test(query.trim()) &&
        !entry.title.includes(' ') &&
        roman.joined.includes(entry.roman.joined[0]!);
      offer(named ? { ...score, distance: score.distance - 2 } : score);
      const english = scoreEnglish(query, entry.english);
      offer(
        short && english?.tier === 0 ? { ...english, distance: english.distance - 1 } : english,
      );
      // Summaries are long: only whole words of 3+ skeleton letters count there.
      if (!best && summaryWords(roman)) {
        const summary = scoreRoman(roman, entry.summary, { fuzzy: false });
        if (summary?.tier === 0) offer({ tier: summaryTier, distance: summary.distance });
      }
    }
    if (best) scored.push({ topic, score: best, index });
  });
  scored.sort(
    (a, b) => a.score.tier - b.score.tier || a.score.distance - b.score.distance || a.index - b.index,
  );
  return scored.map(({ topic }) => topic);
}
