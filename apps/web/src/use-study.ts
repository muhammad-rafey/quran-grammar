import { useEffect, useState } from 'react';
import { isStudyData, type StudyData } from '@quran-grammar/core';
import { loadResource, type LoadError } from './load-resource';

// Recently viewed chapters, so returning to one (browser Back, a topic example) is instant.
const recent = new Map<number, StudyData>();
const RECENT_LIMIT = 6;
function remember(study: StudyData) {
  recent.delete(study.surah.number);
  recent.set(study.surah.number, study);
  while (recent.size > RECENT_LIMIT) recent.delete(recent.keys().next().value as number);
}

export function useStudy(surahNumber: number) {
  const [data, setData] = useState<StudyData | null>(() => recent.get(surahNumber) ?? null);
  const [failure, setFailure] = useState<{ surah: number; error: LoadError } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const cached = recent.get(surahNumber);
    if (cached) {
      remember(cached);
      setData(cached);
      setFailure(null);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setFailure(null);
    const parse = (payload: unknown) =>
      isStudyData(payload) && payload.surah.number === surahNumber ? payload : null;
    void loadResource(`/api/v1/surahs/${surahNumber}`, parse, controller, 'study').then(
      (result) => {
        if ('data' in result) remember(result.data);
        if (!active) return;
        if ('data' in result) setData(result.data);
        else setFailure({ surah: surahNumber, error: result.error });
      },
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, surahNumber]);
  const current = data?.surah.number === surahNumber ? data : (recent.get(surahNumber) ?? null);
  return {
    data: current,
    error: failure?.surah === surahNumber ? failure.error : null,
    retry: () => setAttempt((value) => value + 1),
  };
}

/** Whether the window has at most this width; also the limits of the media queries in styles.css. */
function useNarrowWindow(maxWidth: number) {
  const query = `(max-width: ${maxWidth}px)`;
  const [narrow, setNarrow] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return narrow;
}

/** No room for the word panel beside the Quranic text: a word opens in a sheet. */
export const useMobileLayout = () => useNarrowWindow(1023);

/** A phone: pickers are sheets and a grammar topic fills the screen. */
export const usePhoneLayout = () => useNarrowWindow(600);
