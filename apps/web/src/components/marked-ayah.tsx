import {
  exampleQuranText,
  spaceQuranText,
  splitAyahAtWord,
  type QuestionAyah,
  type ReadingFont,
} from '@quran-grammar/core';

/** An ayah with one of its words marked, as the Quran font writes it (see quranText). */
export function MarkedAyah({
  texts,
  wordId,
  quranFont,
}: {
  texts: QuestionAyah;
  wordId: string;
  quranFont: ReadingFont;
}) {
  const { word, ayah } = exampleQuranText(texts, quranFont);
  const parts = splitAyahAtWord(ayah, word, Number(wordId.split(':')[2]));
  return (
    <p className="marked-ayah arabic" lang="ar" translate="no" dir="rtl">
      {parts ? (
        <>
          {parts.before && spaceQuranText(`${parts.before} `, quranFont)}
          <mark>{parts.word}</mark>
          {parts.after && spaceQuranText(` ${parts.after}`, quranFont, parts.word)}
        </>
      ) : (
        spaceQuranText(ayah, quranFont)
      )}
    </p>
  );
}
