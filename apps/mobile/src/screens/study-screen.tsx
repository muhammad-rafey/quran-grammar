import {
  Fragment,
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
} from 'react';
import {
  FlatList,
  Platform,
  type FlatListProps,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextLayoutEvent,
  type TextStyle,
  type ViewStyle,
  type ViewToken,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatCount,
  matchesWord,
  getJuzForAyah,
  getSurahTitle,
  juzCatalog,
  translationText,
  quranText,
  quranAyahEndGap,
  quranWordGap,
  type Ayah,
  type PartOfSpeechFilter,
  type StudyData,
  type UiLanguage,
  type Word,
} from '@quran-grammar/core';
import { AppIcon } from '@/components/app-icon';
import { Action, DataStatus, InitialDataState, Label, Paragraph } from '@/components/study-ui';
import { InlineText, QuranWord, Text, useFontScale } from '@/components/text';
import { useStudy, type StudyFocus } from '@/state/study-provider';
import { useInterface } from '@/state/preferences-provider';
import { tabBackTarget } from '@/state/back-navigation';
import { useHardwareBack } from '@/state/use-back';
import { useTopInset } from '@/state/use-top-inset';
import { setReportedScreen } from '@/state/error-reports';
import { keepReadingPlace, readingPlace } from '@/state/reading-place';
import { raisedEdge } from '@/theme/raised-edge';
import { cardStyle, lineEndSlack, radius, row, spacing } from '@/theme/tokens';
import { themed, useTheme } from '@/theme/theme';
import { fontStyles, useTypography, type Typography } from '@/theme/typography';
import { FloatingNavigation, type StudyView } from './study-navigation';
import { StudyPicker, type BrowseMode, type PickerKind } from './study-picker';
import { PracticeGrammar } from './practice-grammar';
import { Settings, ToggleRow } from './study-settings';
import { AyahJump, topVisibleAyah, type AyahIndex } from './ayah-scroll';
import {
  ayahAtOffset,
  ayahLines,
  blockIndexOf,
  flowBlockText,
  flowWordsAt,
  groupFlowBlocks,
  lineAtPart,
  partAbove,
  unbrokenWord,
  type AyahLine,
  type FlowBlock,
} from './mushaf-flow';

type SelectedWord = { id: string; ayah: number };
/** Per-language strings and styles shared by every card; one object per language. */
type CardChrome = {
  language: UiLanguage;
  ayahLabel: string;
  wordStudy: string;
  controlRow: ViewStyle;
  fonts: StudyFonts;
  ayahNumberText: StyleProp<TextStyle>;
  ayahCaption: StyleProp<TextStyle>;
};

const isAndroid = Platform.OS === 'android';
const viewabilityConfig = {
  itemVisiblePercentThreshold: 1,
  minimumViewTime: 0,
};
const jumpRetryDelay = 120;
/** How much of the continuous text's top line has to be in view: less than half of a line. */
const topStrip = 24;
// FlatList always renders its first `initialNumToRender` items, so a prepended chunk of the same
// size is rendered in the same commit: no estimated spacer ever sits above the visible ayah, which
// keeps Android's maintainVisibleContentPosition anchored on a real cell.
const prependChunk = 4;
// Continuous reading: each cell is a block of ~180 words (see mushaf-flow.ts).
const flowChunk = 2;
const prependThreshold = 1.5;
/** After adding ayahs above: enough for the list to know its new offset (see `settling`). */
const settleTime = 400;
let listInstances = 0;
// Keeps the visible ayah in place when earlier ayahs are prepended above it, and the visible part of
// Settings when one above it changes its height.
const keepVisibleContent = { minIndexForVisible: 0 };

export default function StudyScreen() {
  const { study, selectedSurah, selectSurah, focus } = useStudy();
  const { ui, count, language, isUrdu, labelText, controlRow, readingLayout, translationId } =
    useInterface();
  const typography = useTypography();
  const { colors } = useTheme();
  const styles = studyStyles(colors);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topInset = useTopInset();
  const fontScale = useFontScale();
  const [view, setView] = useState<StudyView>('words');
  useEffect(() => {
    setReportedScreen({
      tab: view === 'words' ? `surah ${selectedSurah}` : view,
    });
  }, [view, selectedSurah]);
  // Practice and Settings are built at the first visit and then stay, with their scroll position.
  const [visited, setVisited] = useState<{ readonly [tab in StudyView]?: boolean }>({});
  const [mode, setMode] = useState<BrowseMode>('surah');
  const [browseMode, setBrowseMode] = useState<BrowseMode>('surah');
  const [picker, setPicker] = useState<PickerKind>(null);
  const [ayahSelection, setAyahSelection] = useState(() => {
    const { surah, ayah: number } = readingPlace();
    return { surah, number };
  });
  const ayah = ayahSelection.surah === selectedSurah ? ayahSelection.number : 1;
  useEffect(() => keepReadingPlace({ surah: selectedSurah, ayah }), [selectedSurah, ayah]);
  const [selectedWord, setSelectedWord] = useState<SelectedWord | null>(null);
  const [pos, setPos] = useState<PartOfSpeechFilter>('all');
  const [showMeanings, setShowMeanings] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const grammar = readingLayout.grammar;
  const showTranslation = readingLayout.translation;
  // Grammar and translation off: the chapter reads as continuous text, like a printed mushaf.
  const flow = !grammar && !showTranslation;

  // Index once per chapter; the longest lessons have thousands of words.
  const wordsByAyah = useMemo(() => {
    const byAyah = new Map<number, Word[]>();
    for (const word of study?.words ?? []) {
      const entries = byAyah.get(word.ayah);
      if (entries) entries.push(word);
      else byAyah.set(word.ayah, [word]);
    }
    return byAyah;
  }, [study]);
  const { textSizes } = typography;
  // The room below the last ayah, for the bar with the tabs.
  const listEnd = Math.max(insets.bottom, 12) + 100;
  const blockWords = flowWordsAt(textSizes.quran * fontScale);
  // Continuous reading lists blocks of whole ayahs instead of one cell per ayah.
  const blocks = useMemo(
    () =>
      study && flow
        ? groupFlowBlocks(study.ayahs, (number) => wordsByAyah.get(number)?.length ?? 0, blockWords)
        : null,
    [study, flow, wordsByAyah, blockWords],
  );
  const indexOf = useMemo<AyahIndex | undefined>(
    () => (blocks ? (number) => blockIndexOf(blocks, number) : undefined),
    [blocks],
  );

  // --- Ayah jumps on the virtualized list -------------------------------------------------
  const list = useRef<FlatList<ListItem>>(null);
  const [jump] = useState(() => {
    const opening = new AyahJump();
    opening.request(ayahSelection.surah, ayahSelection.number);
    return opening;
  });
  // Bumped to start a fresh list (slice) at a far ayah; see ayah-scroll.ts.
  const [generation, setGeneration] = useState(0);
  const jumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jumpFailed = useRef(false);
  const listSurah = study?.surah.number ?? null;
  const itemCount = blocks ? blocks.length : (study?.ayahs.length ?? 0);
  // A new list instance per Surah, reading layout, translation, fonts or text sizes (different
  // cell heights), also the phone's own, and far jump.
  const layoutKey = `${grammar ? 'grammar' : 'plain'}:${showTranslation ? `translation-${translationId}@${textSizes.translation}` : 'arabic'}:${typography.quranFont.id}@${textSizes.quran}:${typography.urduFont.id}:${fontScale}`;
  // Unique per list instance (returning to a chapter must not reuse an old instance's slice).
  const listKey = useMemo(
    () => `${listSurah}:${layoutKey}:${generation}:${(listInstances += 1)}`,
    [study, layoutKey, generation], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const live = useRef({
    surah: listSurah,
    count: itemCount,
    view,
    ayah,
    listKey,
    start: 0,
    blocks,
    indexOf,
    listEnd,
  });
  // The word that the list marks, where it is drawn.
  const wordSpot = useRef<WordSpot | null>(null);
  // Where each cell sits in the list and, in continuous reading, where each of its ayahs starts (the
  // top of its line), all measured; used by ayah jumps, the current-ayah label and holdPlace.
  const listLayout = useRef({
    width: 0,
    height: 0,
    cells: new Map<string, CellBox>(),
    ayahTops: new Map<string, AyahLine[]>(),
    scrollY: 0,
    /** The content height at which earlier ayahs were last added. */
    prependedAt: 0,
    visible: [] as readonly FlowBlock[],
  });
  // Each list instance measures afresh (before its cells report their layout).
  useLayoutEffect(() => {
    listLayout.current = {
      width: 0,
      height: 0,
      cells: new Map(),
      ayahTops: new Map(),
      scrollY: 0,
      prependedAt: 0,
      visible: [],
    };
  }, [listKey]);
  const recordCell = useCallback((key: string, box: CellBox) => {
    listLayout.current.cells.set(key, box);
  }, []);
  // How much of the reader's ayah is above the top of the screen, by the last measured layout.
  const partRead = useCallback(() => {
    const { ayah: number, blocks: flowBlocks } = live.current;
    const { cells, ayahTops, scrollY } = listLayout.current;
    const block = flowBlocks?.[blockIndexOf(flowBlocks, number)];
    const cell = cells.get(block?.key ?? String(number));
    if (!cell || cell.height === 0) return 0;
    const above = scrollY - cell.top;
    if (!block) return Math.min(1, Math.max(0, above / cell.height));
    const lines = ayahTops.get(block.key) ?? [];
    return partAbove(
      lines,
      block.ayahs.indexOf(number),
      cell.height,
      above + spacing.sm + topStrip,
    );
  }, []);
  const mountStart = useMemo(() => {
    if (listSurah === null) return 0;
    // A layout change keeps the reader's place; a Surah change already requested its start ayah.
    const { surah, ayah: current } = live.current;
    if (!jump.pendingFor(listSurah) && surah === listSurah) {
      const part = partRead();
      if (current > 1 || part > 0) jump.request(listSurah, current, part);
    }
    return jump.mount(listSurah, itemCount, indexOf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- computed once per list instance
  }, [listKey]);
  // Earlier ayahs are prepended in chunks as the reader scrolls up from a far start.
  const [prepended, setPrepended] = useState({ listKey, start: mountStart });
  const start = prepended.listKey === listKey ? prepended.start : mountStart;
  // The first scroll event after that can still tell the old offset, around which the list then drew
  // its cells: the ayah on the screen was gone for a moment. Until it has settled it drops none.
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (!settling) return;
    const timer = setTimeout(() => setSettling(false), settleTime);
    return () => clearTimeout(timer);
  }, [settling, start]);
  const data = useMemo<readonly ListItem[]>(() => {
    const items: readonly ListItem[] = blocks ?? study?.ayahs ?? [];
    return start > 0 ? items.slice(start) : items;
  }, [study, blocks, start]);
  useLayoutEffect(() => {
    live.current = {
      surah: listSurah,
      count: itemCount,
      view,
      ayah,
      listKey,
      start,
      blocks,
      indexOf,
      listEnd,
    };
  });
  const clearJumpTimer = useCallback(() => {
    if (jumpTimer.current !== null) clearTimeout(jumpTimer.current);
    jumpTimer.current = null;
  }, []);
  // Continuous reading: after a jump the label keeps the chosen ayah (its line may start with the
  // previous ayah) until the reader scrolls.
  const flowFollowsReader = useRef(false);
  // When a jump last moved the list: the scroll events that follow are not the reader's.
  const jumpedAt = useRef(0);
  // The list instance the reader has scrolled since the last jump.
  const readerScrolled = useRef<string | null>(null);
  /** Top and bottom of the marked word's block, or of its line in running text, in its cell. */
  const wordBox = useCallback((id: string, cell: CellBox | undefined) => {
    const spot = wordSpot.current;
    if (!cell?.view || spot?.id !== id) return null;
    let box: AyahLine | null = null;
    spot.view.measureLayout(cell.view, (_x, y, _width, height) => {
      const { top, bottom } = spot.line?.() ?? { top: 0, bottom: height };
      box = { top: y + top, bottom: y + bottom };
    });
    return box as AyahLine | null;
  }, []);
  const runJump = useCallback(() => {
    clearJumpTimer();
    const { surah, count, view: currentView, start: sliceStart, blocks: flowBlocks } = live.current;
    const target = list.current;
    // A hidden list has no layout; the jump resumes when the Study tab is shown again.
    if (surah === null || !target || currentView !== 'words') return;
    const index = jump.sliceIndex(surah, count, sliceStart, live.current.indexOf);
    if (index === null) return;
    flowFollowsReader.current = false;
    if (index === 'remount') {
      setGeneration((value) => value + 1);
      return;
    }
    // In a flowing block the ayah can start lines below the block's top: scroll on to its line
    // once the block's text is laid out (onTextLayout runs the jump again).
    const block = flowBlocks?.[sliceStart + index];
    const position = block?.ayahs.indexOf(jump.targetAyah(surah) ?? 0) ?? -1;
    const { width, cells, ayahTops } = listLayout.current;
    const tops = block && ayahTops.get(block.key);
    const cell = cells.get(block?.key ?? String(sliceStart + index + 1));
    const height = cell?.height ?? 0;
    // Part of an ayah can only be skipped once its cell is measured.
    const part = cell ? jump.targetPart(surah) : 0;
    const word = jump.targetWord(surah);
    const awaitingCell = !cell && (jump.targetPart(surah) > 0 || word !== null);
    const awaitingLayout = awaitingCell || (!!block && (position > 0 || part > 0) && !tops);
    let inCell = block
      ? tops && position >= 0
        ? lineAtPart(tops, position, height, part)
        : 0
      : part * height;
    // From the start of the ayah as long as the word is in view then; else with the row above it.
    const box = word === null ? null : wordBox(word, cell);
    const room = listLayout.current.height - live.current.listEnd;
    if (box && box.bottom - inCell > room) inCell = 2 * box.top - box.bottom;
    jumpedAt.current = Date.now();
    readerScrolled.current = null;
    if (index === 0 && inCell === 0) {
      target.scrollToOffset({ offset: 0, animated: false });
      if (!awaitingLayout) jump.cancel();
      // The cells report their layout right after the list does.
      else if (awaitingCell && width > 0) jumpTimer.current = setTimeout(runJump, 0);
      return;
    }
    jumpFailed.current = false;
    // Exactly to the top of an ayah's cell: with a strip of the previous cell in view, the list
    // counted that ayah as visible, and scrolling up to it no longer changed the ayah label.
    const viewOffset = (block ? spacing.sm : 0) - inCell;
    target.scrollToIndex({ index, animated: false, viewOffset });
    // onScrollToIndexFailed runs synchronously inside scrollToIndex and handles recovery.
    if (!jumpFailed.current && jump.succeeded(surah)) {
      jumpTimer.current = setTimeout(runJump, jumpRetryDelay);
    }
  }, [clearJumpTimer, jump, wordBox]);
  const onScrollToIndexFailed = useCallback(() => {
    jumpFailed.current = true;
    const { surah } = live.current;
    if (surah !== null && jump.failed(surah) === 'remount') setGeneration((value) => value + 1);
  }, [jump]);
  // Turning the phone breaks the lines anew: the list keeps its distance from the top of a cell and
  // would show other words there. This puts the reader's ayah back, measured by the old lines; the
  // heights of the new cells arrive right after.
  const holdPlace = useCallback(() => {
    const { surah, ayah: number } = live.current;
    if (surah === null) return;
    if (!jump.pendingFor(surah)) jump.request(surah, number, partRead());
    readerScrolled.current = null;
    clearJumpTimer();
    jumpTimer.current = setTimeout(runJump, 0);
  }, [clearJumpTimer, jump, partRead, runJump]);
  const onListLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      const turned = listLayout.current.width > 0 && listLayout.current.width !== width;
      listLayout.current.width = width;
      listLayout.current.height = height;
      // Continuous text tells of its new lines itself (onFlowTops).
      if (turned && !live.current.blocks) holdPlace();
      else runJump();
    },
    [holdPlace, runJump],
  );
  // Prepend only once the reader scrolls: right after a jump the list sits exactly at its first
  // cell, and Android's maintainVisibleContentPosition anchors on the first view crossing the top.
  const prependEarlier = useCallback(() => {
    const { listKey: key, start: sliceStart, blocks: flowBlocks } = live.current;
    if (sliceStart > 0 && readerScrolled.current === key) {
      const size = flowBlocks ? flowChunk : prependChunk;
      setPrepended({ listKey: key, start: Math.max(0, sliceStart - size) });
      setSettling(true);
    }
  }, []);
  useEffect(() => clearJumpTimer, [clearJumpTimer]);
  // A word screen (deep link, or the reader moving to another word there) asks the study list to
  // mark that word and to show it. A different chapter's list mounts at the target.
  const wordInView = useCallback(
    ({ surah, ayah: number, wordId }: StudyFocus) => {
      const { surah: listed, blocks: flowBlocks, listEnd: end } = live.current;
      if (listed !== surah) return false;
      const { cells, scrollY, height } = listLayout.current;
      const block = flowBlocks?.[blockIndexOf(flowBlocks, number)];
      const cell = cells.get(block?.key ?? String(number));
      const box = wordId === null ? null : wordBox(wordId, cell);
      if (!cell || !box) return false;
      return cell.top + box.top >= scrollY && cell.top + box.bottom <= scrollY + height - end;
    },
    [wordBox],
  );
  const showFocus = useCallback(
    (target: StudyFocus) => {
      clearJumpTimer();
      jump.request(target.surah, target.ayah, 0, target.wordId);
      setAyahSelection({ surah: target.surah, number: target.ayah });
      if (live.current.surah === target.surah) runJump();
    },
    [jump, runJump, clearJumpTimer],
  );
  const appliedFocus = useRef(0);
  const markedFocus = useRef<StudyFocus | null>(null);
  useEffect(() => {
    if (!focus || focus.seq === appliedFocus.current) return;
    appliedFocus.current = focus.seq;
    // A link can arrive while another tab is open.
    setView('words');
    setSelectedWord(focus.wordId ? { id: focus.wordId, ayah: focus.ayah } : null);
    markedFocus.current = focus.wordId ? focus : null;
    if (!focus.wordId) showFocus(focus);
  }, [focus, showFocus]);
  // Once the word is marked it is known where it stands: the list only moves if it is out of view.
  useEffect(() => {
    const target = markedFocus.current;
    if (!target || target.wordId !== selectedWord?.id) return;
    markedFocus.current = null;
    if (!wordInView(target)) showFocus(target);
  }, [selectedWord, wordInView, showFocus]);
  useEffect(() => {
    if (view === 'words') runJump();
  }, [view, runJump]);

  // Continuous reading: the current ayah is the one of the first line that is not mostly cut off.
  const trackFlowAyah = useCallback(() => {
    const { surah, blocks: flowBlocks } = live.current;
    if (surah === null || !flowBlocks || !flowFollowsReader.current) return;
    if (jump.pendingFor(surah)) return;
    const measured = listLayout.current;
    const y = measured.scrollY + spacing.sm + topStrip;
    let found: FlowBlock | undefined;
    let foundTop = 0;
    // Visible blocks only: cells scrolled out of the window keep stale offsets after a prepend.
    for (const block of measured.visible) {
      const top = measured.cells.get(block.key)?.top;
      if (top !== undefined && top <= y && (!found || top > foundTop)) {
        found = block;
        foundTop = top;
      }
    }
    if (!found) return;
    const number = ayahAtOffset(found.ayahs, measured.ayahTops.get(found.key), y - foundTop);
    if (number !== live.current.ayah) setAyahSelection({ surah, number });
  }, [jump]);
  // FlatList requires one onViewableItemsChanged per list instance; the list is keyed by Surah.
  const onViewableItemsChanged = useMemo(() => {
    const surah = listSurah;
    return ({ viewableItems }: { viewableItems: ViewToken<ListItem>[] }) => {
      if (surah === null || live.current.surah !== surah) return;
      if (live.current.blocks) {
        const visible = viewableItems
          .filter((entry) => entry.isViewable)
          .map((entry) => entry.item)
          .filter(isFlowBlock);
        if (visible.length > 0) listLayout.current.visible = visible;
        trackFlowAyah();
        return;
      }
      if (jump.pendingFor(surah)) return;
      const top = topVisibleAyah(viewableItems as ViewToken<Ayah>[]);
      if (top !== null && top !== live.current.ayah) setAyahSelection({ surah, number: top });
    };
  }, [listSurah, jump, trackFlowAyah]);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const measured = listLayout.current;
      // Turning the phone moves the text before the list tells of its new width; holdPlace needs the
      // old position.
      if (Math.abs(layoutMeasurement.width - measured.width) > 1) return;
      const upwards = contentOffset.y < measured.scrollY;
      measured.scrollY = contentOffset.y;
      // TalkBack, a mouse wheel and arrow keys scroll without a drag (see onScrollBeginDrag).
      const { surah, listKey: key } = live.current;
      if (surah !== null && !jump.pendingFor(surah) && Date.now() - jumpedAt.current > 1000) {
        readerScrolled.current = key;
        flowFollowsReader.current = true;
      }
      // Not while the reader moves down: the first flick after a jump then ran into blank space.
      if (
        upwards &&
        readerScrolled.current === key &&
        contentOffset.y < layoutMeasurement.height * prependThreshold &&
        // Once per chunk: until the new cells are laid out the offset is still the old one.
        contentSize.height !== measured.prependedAt
      ) {
        measured.prependedAt = contentSize.height;
        prependEarlier();
      }
      trackFlowAyah();
    },
    [jump, trackFlowAyah, prependEarlier],
  );
  // A block's text was laid out: remember where its ayahs start, and finish a jump into it.
  const onFlowTops = useCallback(
    (key: string, ayahs: readonly number[], tops: AyahLine[]) => {
      const { ayahTops } = listLayout.current;
      const { surah, ayah: number } = live.current;
      const old = ayahTops.get(key);
      const anew =
        ayahs.includes(number) &&
        old?.some((line, index) => Math.abs(line.top - tops[index]!.top) > 1);
      if (anew) holdPlace();
      ayahTops.set(key, tops);
      const target = surah === null ? null : jump.targetAyah(surah);
      if (!anew && target !== null && ayahs.includes(target)) runJump();
    },
    [jump, runJump, holdPlace],
  );
  const onScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      readerScrolled.current = live.current.listKey;
      flowFollowsReader.current = true;
      jump.cancel();
      clearJumpTimer();
      // Android sends no scroll events for a drag beyond the top of the slice.
      if (isAndroid && event.nativeEvent.contentOffset.y <= 0) prependEarlier();
    },
    [jump, clearJumpTimer, prependEarlier],
  );

  // --- Cards ---------------------------------------------------------------------------------
  const openWord = useCallback(
    (word: Word) => {
      setSelectedWord({ id: word.id, ayah: word.ayah });
      router.navigate({
        pathname: '/word/[id]',
        params: { id: word.id, source: 'study' },
      });
    },
    [router],
  );
  const chrome = useMemo<CardChrome>(() => {
    return {
      language,
      ayahLabel: ui.ayah,
      wordStudy: ui.wordStudy,
      controlRow,
      fonts:
        fontScale > 1
          ? { ...fontStyles(typography, studyFonts), tokenSize: wideToken }
          : fontStyles(typography, studyFonts),
      ayahNumberText: [labelText(13), styles.ayahNumberText],
      ayahCaption: [labelText(12), styles.ayahCaption],
    };
  }, [language, ui, labelText, controlRow, typography, fontScale, styles]);
  const selectedId = selectedWord?.id ?? null;
  const selectedAyah = selectedWord?.ayah ?? null;
  const renderItem = useCallback<ListRenderItem<ListItem>>(
    ({ item }) =>
      !study ? null : isFlowBlock(item) ? (
        <FlowBlockText
          block={item}
          wordsByAyah={wordsByAyah}
          selectedId={
            selectedAyah !== null && item.ayahs.includes(selectedAyah) ? selectedId : null
          }
          chrome={chrome}
          onOpen={openWord}
          onTops={onFlowTops}
        />
      ) : (
        <AyahCard
          ayah={item}
          words={wordsByAyah.get(item.number) ?? noWords}
          study={study}
          // Only the card holding the selected word re-renders when the selection changes.
          selectedId={selectedAyah === item.number ? selectedId : null}
          pos={pos}
          showMeanings={showMeanings}
          showTranslation={showTranslation}
          translationId={translationId}
          grammar={grammar}
          chrome={chrome}
          onOpen={openWord}
        />
      ),
    [
      study,
      onFlowTops,
      wordsByAyah,
      selectedAyah,
      selectedId,
      pos,
      showMeanings,
      showTranslation,
      translationId,
      grammar,
      chrome,
      openWord,
    ],
  );

  const filters = useMemo<{ value: PartOfSpeechFilter; label: string }[]>(
    () => [
      { value: 'all', label: ui.allWords },
      { value: 'noun', label: ui.noun },
      { value: 'verb', label: ui.verb },
      { value: 'particle', label: ui.particle },
      { value: 'pronoun', label: ui.pronoun },
    ],
    [ui],
  );
  const listHeader = useMemo(
    () => (
      <View style={styles.listHeader}>
        {/* Without a chapter, InitialDataState below already shows the loading or error state. */}
        {study ? <DataStatus /> : null}
        {grammar && filtersOpen && (
          <View style={styles.filterPanel} testID="filter-panel">
            <Label style={{ fontWeight: '600' }}>{ui.wordType}</Label>
            <View style={{ ...controlRow, flexWrap: 'wrap', gap: spacing.sm }}>
              {filters.map((filter) => (
                <Pressable
                  key={filter.value}
                  testID={`filter-${filter.value}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: pos === filter.value }}
                  onPress={() => setPos(filter.value)}
                  style={({ pressed }) => [
                    styles.filterChip,
                    pos === filter.value && styles.filterChipActive,
                    pressed && styles.pressedFade,
                  ]}
                >
                  <Text
                    style={[
                      labelText(14),
                      {
                        color: pos === filter.value ? colors.onPrimary : colors.ink,
                      },
                    ]}
                  >
                    {filter.label}
                    {lineEndSlack}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ToggleRow
              testID="meaning-toggle"
              label={ui.wordMeanings}
              value={showMeanings}
              onValueChange={setShowMeanings}
            />
            <Action
              quiet
              disabled={pos === 'all' && showMeanings}
              onPress={() => {
                setPos('all');
                setShowMeanings(true);
              }}
            >
              {ui.reset}
            </Action>
          </View>
        )}
      </View>
    ),
    [
      study,
      grammar,
      filtersOpen,
      ui,
      controlRow,
      filters,
      pos,
      labelText,
      showMeanings,
      styles,
      colors,
    ],
  );
  const listContent = useMemo(
    () => [styles.listContent, { paddingBottom: listEnd }],
    [listEnd, styles],
  );
  const tabContent = useMemo(() => [listContent, styles.tabContent], [listContent, styles]);

  // --- Header and navigation -------------------------------------------------------------
  const currentJuz =
    getJuzForAyah(selectedSurah, ayah) ??
    juzCatalog.find((item) => item.surahNumbers.includes(selectedSurah));
  const chooseAyah = (number: number) => {
    setPicker(null);
    setAyahSelection({ surah: selectedSurah, number });
    jump.request(selectedSurah, number);
    runJump();
  };
  const changeView = (next: StudyView) => {
    if (next === view) return;
    if (!visited[next]) setVisited({ ...visited, [next]: true });
    setPicker(null);
    setView(next);
  };
  // A link can open another page, which an open picker would cover.
  useFocusEffect(useCallback(() => () => setPicker(null), []));
  // Android back on Practice Grammar or Settings returns to Study instead of closing the app;
  // pushed screens (topic, quiz, word) handle back themselves while they are focused.
  const backTab = tabBackTarget(view, 'words');
  const backToTab = useMemo(
    () =>
      backTab
        ? () => {
            setPicker(null);
            setView(backTab);
          }
        : null,
    [backTab],
  );
  useHardwareBack(backToTab);
  const filtersActive = pos !== 'all' || !showMeanings;
  // Nastaliq letters stand low in their tall lines: these two would nearly touch the edge below.
  const pillValue =
    isUrdu && typography.urduFont.kind === 'nastaliq' ? styles.raisedValue : undefined;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: topInset,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View style={[styles.header, view !== 'words' && styles.hidden]}>
        <View style={{ ...controlRow, alignItems: 'stretch', gap: spacing.sm }}>
          {/* The rounded clip also rounds Android's keyboard-focus highlight, which is drawn over the
                whole pill when focus returns to it after a picker search submitted with a hardware
                Enter key (it was a grey square until the next touch). */}
          <View style={styles.chapterClip}>
            <Pressable
              testID="chapter-picker"
              accessibilityRole="button"
              accessibilityLabel={`${mode === 'surah' ? ui.selectSurah : ui.selectJuz}, ${getSurahTitle(selectedSurah, language)}`}
              onPress={() => {
                setBrowseMode(mode);
                setPicker('chapter');
              }}
              style={({ pressed }) => [
                controlRow,
                styles.chapterButton,
                raisedEdge(pressed, 3, { minHeight: 66 }),
              ]}
            >
              <View style={{ flex: 1 }}>
                <Label control muted style={{ fontSize: 11, lineHeight: 18 }}>
                  {mode === 'surah' || !currentJuz
                    ? ui.surah
                    : `${ui.juz} ${count(currentJuz.number)}`}
                </Label>
                <Label control oneLine style={{ fontSize: 18, fontWeight: '700', ...pillValue }}>
                  {getSurahTitle(selectedSurah, language)}
                </Label>
              </View>
              <AppIcon name="down" size={17} />
            </Pressable>
          </View>
          <View style={styles.pillClip}>
            <Pressable
              testID="ayah-picker"
              accessibilityRole="button"
              accessibilityLabel={`${ui.selectAyah}, ${ui.ayah} ${count(ayah)}`}
              accessibilityState={{ disabled: !study }}
              disabled={!study}
              onPress={() => setPicker('ayah')}
              style={({ pressed }) => [
                controlRow,
                styles.ayahButton,
                { backgroundColor: pressed ? colors.lime : colors.wash },
              ]}
            >
              <View>
                <Label control muted style={{ fontSize: 11, lineHeight: 18 }}>
                  {ui.ayah}
                </Label>
                <Label
                  control
                  style={{
                    fontSize: 19,
                    fontWeight: '700',
                    textAlign: 'center',
                    ...pillValue,
                  }}
                >
                  {count(ayah)}
                </Label>
              </View>
              <AppIcon name="down" size={17} />
            </Pressable>
          </View>
          {grammar && (
            <View style={styles.pillClip}>
              <Pressable
                testID="filter-toggle"
                accessibilityRole="button"
                accessibilityLabel={ui.filters}
                accessibilityState={{ expanded: filtersOpen }}
                accessibilityValue={
                  filtersActive
                    ? {
                        text: filters.find((filter) => filter.value === pos)?.label ?? '',
                      }
                    : undefined
                }
                onPress={() => setFiltersOpen(!filtersOpen)}
                style={({ pressed }) => [
                  styles.filterButton,
                  {
                    backgroundColor:
                      filtersOpen || filtersActive
                        ? colors.lime
                        : pressed
                          ? colors.wash
                          : colors.paper,
                  },
                ]}
              >
                <AppIcon name="filter" />
                {filtersActive ? <View style={styles.filterDot} /> : null}
              </Pressable>
            </View>
          )}
        </View>
      </View>
      {/* The study list stays mounted (but hidden) on other tabs so its position survives. */}
      <View style={[styles.fill, view !== 'words' && styles.hidden]}>
        {/* Above the list, not its header: the list keeps its visible ayah anchored while earlier
            ayahs are prepended, which would also hide a header that opens at the top. */}
        {listHeader}
        {study ? (
          <CellLayouts.Provider value={recordCell}>
            <WordSpots.Provider value={wordSpot}>
              <FlatList
                key={listKey}
                ref={list}
                testID="study-screen"
                data={data}
                renderItem={renderItem}
                keyExtractor={ayahKey}
                contentContainerStyle={
                  isAndroid && start > 0 ? [listContent, styles.alwaysScrolls] : listContent
                }
                contentInsetAdjustmentBehavior="automatic"
                keyboardShouldPersistTaps="handled"
                initialNumToRender={flow ? flowChunk : prependChunk}
                maxToRenderPerBatch={flow ? 1 : 3}
                updateCellsBatchingPeriod={60}
                windowSize={flow ? 5 : 7}
                disableVirtualization={settling}
                CellRendererComponent={MeasuredCell}
                onScroll={onScroll}
                scrollEventThrottle={flow ? 100 : undefined}
                removeClippedSubviews={isAndroid}
                viewabilityConfig={viewabilityConfig}
                onViewableItemsChanged={onViewableItemsChanged}
                onScrollToIndexFailed={onScrollToIndexFailed}
                maintainVisibleContentPosition={keepVisibleContent}
                onScrollBeginDrag={onScrollBeginDrag}
                // A tap on the iPhone's status bar leads to the first cell there is.
                onScrollToTop={() => {
                  if (start > 0) chooseAyah(1);
                }}
                onLayout={onListLayout}
              />
            </WordSpots.Provider>
          </CellLayouts.Provider>
        ) : (
          <InitialDataState />
        )}
      </View>
      {visited.practice && (
        <ScrollView
          style={[styles.fill, view !== 'practice' && styles.hidden]}
          contentContainerStyle={tabContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <PracticeGrammar />
        </ScrollView>
      )}
      {visited.settings && (
        <ScrollView
          style={[styles.fill, view !== 'settings' && styles.hidden]}
          contentContainerStyle={[tabContent, styles.settingsContent]}
          // Another font changes the height of the text-size preview above the fonts.
          maintainVisibleContentPosition={keepVisibleContent}
        >
          <Settings />
        </ScrollView>
      )}
      <FloatingNavigation value={view} onChange={changeView} />
      <StudyPicker
        kind={picker}
        mode={browseMode}
        ayah={ayah}
        ayahCount={study?.surah.ayahCount ?? 0}
        surah={selectedSurah}
        onMode={setBrowseMode}
        onClose={() => setPicker(null)}
        onChooseAyah={chooseAyah}
        onChooseSurah={(number, startAyah) => {
          setMode(browseMode);
          setPicker(null);
          if (number === selectedSurah) {
            chooseAyah(startAyah);
            return;
          }
          // Applied once that chapter's list is on screen; never to the chapter shown now.
          jump.request(number, startAyah);
          clearJumpTimer();
          setAyahSelection({ surah: number, number: startAyah });
          selectSurah(number);
        }}
      />
    </View>
  );
}

const noWords: readonly Word[] = [];
type ListItem = Ayah | FlowBlock;
const isFlowBlock = (item: ListItem): item is FlowBlock => 'ayahs' in item;
const ayahKey = (item: ListItem) => (isFlowBlock(item) ? item.key : String(item.number));

/** Records where each cell of the list is, by its key (see listLayout). */
type Drawn = Pick<View, 'measureLayout'>;
type CellBox = { readonly top: number; readonly height: number; readonly view: View | null };
const CellLayouts = createContext<((key: string, box: CellBox) => void) | null>(null);
type CellProps = ComponentProps<NonNullable<FlatListProps<ListItem>['CellRendererComponent']>>;
function MeasuredCell({ cellKey, item: _item, index: _index, onLayout, ...props }: CellProps) {
  const record = useContext(CellLayouts);
  const view = useRef<View>(null);
  return (
    <View
      {...props}
      ref={view}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        record?.(cellKey, { top: y, height, view: view.current });
        onLayout?.(event);
      }}
    />
  );
}

/** Where the marked word is drawn (see wordBox): its own block, or a line of a running text. */
type WordSpot = {
  readonly id: string;
  readonly view: Drawn;
  readonly line?: () => AyahLine | undefined;
};
const WordSpots = createContext<RefObject<WordSpot | null> | null>(null);

/** The ref of the view in which the marked word `id` is drawn. */
function useWordSpot(id: string | null, line?: WordSpot['line']) {
  const spot = useContext(WordSpots);
  return useMemo(
    () =>
      spot && id !== null
        ? (view: Drawn | null) => {
            if (view) spot.current = { id, view, line };
            else if (spot.current?.id === id) spot.current = null;
          }
        : undefined,
    [spot, id, line],
  );
}

type FlowTextProps = {
  ayahs: readonly number[];
  wordsOf: (ayah: number) => readonly Word[];
  selectedId: string | null;
  chrome: CardChrome;
  onOpen: (word: Word) => void;
  justify?: boolean;
  onTops?: (tops: AyahLine[]) => void;
};

/**
 * The end-of-ayah sign (U+06DD) with the ayah's number inside it. The text engine of older Android
 * versions draws the number beside an empty sign in most fonts, so they get ornate brackets.
 */
const ayahMarker = (number: string) =>
  Platform.OS === 'android' && Platform.Version < 34 ? `\uFD3F${number}\uFD3E` : `\u06DD${number}`;

/**
 * Running Quranic text: every word can be opened, and each ayah ends with its marker, kept on the
 * line of the ayah's last word by a no-break gap. IndoPak fonts get wider word gaps (see
 * quranWordGap) so pause marks do not overprint the next word.
 */
const FlowText = memo(function FlowText({
  ayahs,
  wordsOf,
  selectedId,
  chrome,
  onOpen,
  justify = false,
  onTops,
}: FlowTextProps) {
  const styles = studyStyles(useTheme().colors);
  const font = chrome.fonts.quranFont;
  const { pieces, starts } = useMemo(
    () =>
      flowBlockText(ayahs, wordsOf, (word) => unbrokenWord(quranText(word, font)), {
        word: (previous) => quranWordGap(previous, font),
        end: (lastWord) => quranAyahEndGap(lastWord, font),
        marker: (number) => ayahMarker(formatCount(number, 'ur')),
      }),
    [ayahs, wordsOf, font],
  );
  const lines = useRef<TextLayoutEvent['nativeEvent']['lines']>([]);
  const markedLine = useCallback(() => {
    let offset = 0;
    for (const piece of pieces) {
      offset += piece.lead.length;
      if (piece.kind === 'word' && piece.word.id === selectedId)
        return ayahLines(lines.current, [offset])[0];
      offset += piece.text.length;
    }
  }, [pieces, selectedId]);
  const spot = useWordSpot(selectedId, markedLine);
  const onTextLayout = useCallback(
    (event: TextLayoutEvent) => {
      lines.current = event.nativeEvent.lines;
      onTops?.(ayahLines(lines.current, starts));
    },
    [onTops, starts],
  );
  return (
    <Text
      ref={spot}
      style={justify ? chrome.fonts.flowArabic : chrome.fonts.plainArabic}
      // Greedy line breaking (Android): the default breaker may plan a justified line slightly wider
      // than the box, counting on shrinking its spaces, and such RTL lines ran past the right edge
      // (seen with Al Qalam at 2:254-255). Greedy lines always fit; justification then stretches.
      textBreakStrategy="simple"
      onTextLayout={onTextLayout}
    >
      {pieces.map((piece) =>
        piece.kind === 'word' ? (
          <Fragment key={piece.word.id}>
            {piece.lead}
            <InlineText
              testID={`word-${piece.word.id}`}
              onPress={() => onOpen(piece.word)}
              style={piece.word.id === selectedId ? styles.plainSelected : undefined}
            >
              {piece.text}
            </InlineText>
          </Fragment>
        ) : (
          <Fragment key={`end-${piece.ayah}`}>
            {piece.lead}
            <InlineText testID={`ayah-end-${piece.ayah}`} style={styles.ayahEnd}>
              {piece.text}
            </InlineText>
          </Fragment>
        ),
      )}
    </Text>
  );
});

/** One cell of continuous reading: a block of whole ayahs as one justified text. */
const FlowBlockText = memo(function FlowBlockText({
  block,
  wordsByAyah,
  selectedId,
  chrome,
  onOpen,
  onTops,
}: {
  block: FlowBlock;
  wordsByAyah: ReadonlyMap<number, readonly Word[]>;
  selectedId: string | null;
  chrome: CardChrome;
  onOpen: (word: Word) => void;
  onTops: (key: string, ayahs: readonly number[], tops: AyahLine[]) => void;
}) {
  const wordsOf = useCallback((ayah: number) => wordsByAyah.get(ayah) ?? noWords, [wordsByAyah]);
  const reportTops = useCallback(
    (tops: AyahLine[]) => onTops(block.key, block.ayahs, tops),
    [onTops, block],
  );
  return (
    <View testID={`flow-block-${block.ayahs[0]}`}>
      <FlowText
        ayahs={block.ayahs}
        wordsOf={wordsOf}
        selectedId={selectedId}
        chrome={chrome}
        onOpen={onOpen}
        justify
        onTops={reportTops}
      />
    </View>
  );
});

type AyahCardProps = {
  ayah: Ayah;
  words: readonly Word[];
  study: StudyData;
  selectedId: string | null;
  pos: PartOfSpeechFilter;
  showMeanings: boolean;
  showTranslation: boolean;
  /** The selected ayah translation (shown when showTranslation and the ayah has its text). */
  translationId: string;
  grammar: boolean;
  chrome: CardChrome;
  onOpen: (word: Word) => void;
};

const AyahCard = memo(function AyahCard({
  ayah,
  words,
  study,
  selectedId,
  pos,
  showMeanings,
  showTranslation,
  translationId,
  grammar,
  chrome,
  onOpen,
}: AyahCardProps) {
  const styles = studyStyles(useTheme().colors);
  const translation = showTranslation ? translationText(ayah.translations, translationId) : '';
  const ayahs = useMemo(() => [ayah.number], [ayah.number]);
  const wordsOf = useCallback(() => words, [words]);
  const spot = useWordSpot(grammar ? selectedId : null);
  if (!grammar) {
    return (
      <View style={styles.plainAyah} testID={`ayah-${ayah.number}`}>
        <FlowText
          ayahs={ayahs}
          wordsOf={wordsOf}
          selectedId={selectedId}
          chrome={chrome}
          onOpen={onOpen}
        />
        {!!translation && (
          <View style={styles.translationBody}>
            <Paragraph translation>{translation}</Paragraph>
          </View>
        )}
      </View>
    );
  }
  return (
    <View
      style={[styles.ayahCard, ayah.number > 1 && styles.ayahCardBelow]}
      testID={`ayah-${ayah.number}`}
    >
      <View style={[chrome.controlRow, { gap: spacing.sm }]}>
        <View style={styles.ayahNumber}>
          <Text style={chrome.ayahNumberText}>{formatCount(ayah.number, chrome.language)}</Text>
        </View>
        <Text style={chrome.ayahCaption}>
          {chrome.ayahLabel}
          {lineEndSlack}
        </Text>
      </View>
      <View style={styles.wordRow}>
        {words.map((word) => (
          <WordToken
            key={word.id}
            word={word}
            selected={word.id === selectedId}
            spot={word.id === selectedId ? spot : undefined}
            matched={pos === 'all' || matchesWord(word, study, '', pos)}
            showMeaning={showMeanings}
            wordStudy={chrome.wordStudy}
            fonts={chrome.fonts}
            onOpen={onOpen}
          />
        ))}
      </View>
      {!!translation && (
        <View style={[styles.translation, styles.translationBody]}>
          <Paragraph translation>{translation}</Paragraph>
        </View>
      )}
    </View>
  );
});

const WordToken = memo(function WordToken({
  word,
  matched,
  selected,
  spot,
  showMeaning,
  wordStudy,
  fonts,
  onOpen,
}: {
  word: Word;
  matched: boolean;
  selected: boolean;
  spot: ReturnType<typeof useWordSpot>;
  showMeaning: boolean;
  wordStudy: string;
  fonts: StudyFonts;
  onOpen: (word: Word) => void;
}) {
  const styles = studyStyles(useTheme().colors);
  const tone =
    word.pos === 'verb' ? fonts.verb : word.pos === 'particle' ? fonts.particle : fonts.noun;
  return (
    <Pressable
      ref={spot}
      testID={`word-${word.id}`}
      accessibilityRole="button"
      accessibilityLabel={[quranText(word, fonts.quranFont), word.meaningUrdu, word.posUrdu]
        .filter(Boolean)
        .join('، ')}
      accessibilityHint={wordStudy}
      accessibilityState={{ selected }}
      onPress={() => onOpen(word)}
      style={({ pressed }) => [
        styles.token,
        fonts.tokenSize,
        selected && styles.tokenSelected,
        pressed && styles.tokenPressed,
        !matched && styles.tokenDimmed,
      ]}
    >
      <QuranWord
        word={quranText(word, fonts.quranFont)}
        font={fonts.quranFont}
        style={fonts.tokenArabic}
      />
      {showMeaning && !!word.meaningUrdu && (
        <Text style={fonts.tokenMeaning}>
          {word.meaningUrdu}
          {lineEndSlack}
        </Text>
      )}
      {/* Stretch the label to the token: on Android a shrink-wrapped RTL label can be laid
          out wider than it was measured, which clipped its last word (e.g. 56:2:2). It sits at
          the bottom so blocks without a meaning line up with their neighbours. */}
      <View style={[tone.wash, styles.posLabel]}>
        <Text style={tone.text}>
          {word.posUrdu}
          {lineEndSlack}
        </Text>
      </View>
    </Pressable>
  );
});

const posLabel = {
  alignSelf: 'stretch',
  paddingHorizontal: spacing.sm,
  paddingVertical: 2,
  borderRadius: radius.sm,
} as const;

/**
 * With enlarged Quran text, here or through the phone's text size, a block may grow to the row width
 * (at 175% a long word is wider than the usual limit); the meaning line keeps its own 180dp limit, so
 * the block still wraps its label.
 */
const wideToken = { maxWidth: '100%' } as const;

/** The study cards' font-dependent styles, built once per font pair (see fontStyles). */
function studyFonts(typography: Typography) {
  const { colors } = typography;
  const posText = {
    ...typography.small,
    ...typography.urduText(13, 22),
    textAlign: 'center',
  } as const;
  const tone = (backgroundColor: string, color: string) =>
    StyleSheet.create({
      wash: { ...posLabel, backgroundColor },
      text: { ...posText, color },
    });
  return {
    /** The Quran font in use: IndoPak fonts show the IndoPak text (see quranText). */
    quranFont: typography.quranFont,
    ...StyleSheet.create({
      tokenSize: typography.textSizes.quran > 1 ? wideToken : {},
      tokenArabic: typography.arabic,
      tokenMeaning: {
        ...typography.small,
        color: colors.ink,
        textAlign: 'center',
        maxWidth: 180,
      },
      plainArabic: typography.arabic,
      // Justified like a printed mushaf (Android 8+ justifies between words; RTL keeps the last
      // line at the start).
      // Android: React Native lays a justified Text out with the paragraph's layout direction
      // (LTR in this app) against the RTL script and so aligns it ALIGN_OPPOSITE: lines that cannot
      // be stretched (a block's last line, one-word lines at large text sizes) sat at the left and
      // an overfull line overflowed (and was clipped) at the right. An RTL layout direction keeps
      // them at the start (right).
      // iOS also stretches lines inside the words. Amiri and Al Qalam lengthen their strokes for it;
      // in the plain Naskh fonts the joined letters came apart, so those lines are not justified.
      flowArabic: {
        ...typography.arabic,
        ...(isAndroid
          ? { textAlign: 'justify', direction: 'rtl' }
          : typography.quranFont.kind !== 'naskh' && { textAlign: 'justify' }),
      },
    }),
    noun: tone(colors.wash, colors.primary),
    verb: tone(colors.blueWash, colors.blue),
    particle: tone(colors.amberWash, colors.amber),
  };
}
type StudyFonts = ReturnType<typeof studyFonts>;

const studyStyles = themed((colors) =>
  StyleSheet.create({
    fill: { flex: 1 },
    hidden: { display: 'none' },
    header: {
      width: '100%',
      maxWidth: 860,
      alignSelf: 'center',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
    },
    chapterClip: { flex: 1, borderRadius: radius.lg, overflow: 'hidden' },
    pillClip: { borderRadius: radius.lg, overflow: 'hidden' },
    chapterButton: {
      flex: 1,
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.paper,
    },
    ayahButton: {
      flexGrow: 1,
      minHeight: 66,
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
      borderRadius: radius.lg,
    },
    raisedValue: { top: -4 },
    filterButton: {
      flexGrow: 1,
      width: 48,
      minHeight: 66,
      justifyContent: 'center',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.lg,
    },
    filterDot: {
      width: 5,
      height: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    // No top padding: a jump puts its ayah exactly at offset 0 of the content.
    listContent: {
      paddingHorizontal: spacing.lg,
      maxWidth: 860,
      width: '100%',
      alignSelf: 'center',
    },
    // Android starts no drag in a list that fits on the screen: after a jump to a short last ayah
    // the ayahs before it could not be reached (see onScrollBeginDrag).
    alwaysScrolls: { minHeight: '100.5%' },
    tabContent: { paddingTop: spacing.lg },
    settingsContent: { gap: 16 },
    listHeader: {
      width: '100%',
      maxWidth: 860,
      alignSelf: 'center',
      paddingHorizontal: spacing.lg,
      gap: spacing.md,
      paddingBottom: spacing.xs,
    },
    filterPanel: {
      ...cardStyle(colors),
      backgroundColor: colors.mint,
      gap: spacing.md,
      marginBottom: spacing.md,
    },
    filterChip: {
      minHeight: 44,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.paper,
    },
    filterChipActive: { backgroundColor: colors.primary },
    pressedFade: { opacity: 0.7 },
    // Cells carry their own spacing: a container gap would also space FlatList's spacer views.
    ayahCard: {
      ...cardStyle(colors),
      gap: spacing.md,
      marginBottom: spacing.sm,
    },
    ayahCardBelow: { marginTop: spacing.sm },
    ayahNumber: {
      minWidth: 30,
      minHeight: 30,
      paddingHorizontal: 6,
      borderRadius: radius.sm,
      backgroundColor: colors.wash,
      justifyContent: 'center',
      alignItems: 'center',
    },
    ayahNumberText: { fontWeight: '700', textAlign: 'center' },
    ayahCaption: { color: colors.muted },
    translationBody: { gap: 2 },
    posLabel: { marginTop: 'auto' },
    wordRow: {
      ...row,
      flexWrap: 'wrap',
      alignItems: 'stretch',
      gap: spacing.sm,
    },
    translation: {
      borderTopWidth: 1,
      borderColor: colors.border,
      paddingTop: spacing.md,
    },
    token: {
      minWidth: 84,
      // 180dp of label text plus padding, or the widest word with its slack: 4:24:1 («۞ وَٱلْمُحْصَنَـٰتُ»)
      // in Scheherazade New. With less room Android drew it beside the middle.
      maxWidth: 222,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderBottomWidth: 4,
      borderColor: colors.border,
      backgroundColor: colors.paper,
      alignItems: 'center',
      gap: spacing.xs,
    },
    tokenSelected: {
      borderWidth: 2,
      borderBottomWidth: 4,
      borderColor: colors.primary,
      backgroundColor: colors.wash,
    },
    tokenPressed: { ...raisedEdge(true, 4), backgroundColor: colors.wash },
    tokenDimmed: { opacity: 0.5 },
    plainAyah: {
      paddingVertical: spacing.md,
      gap: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    plainSelected: { color: colors.primary, backgroundColor: colors.lime },
    ayahEnd: { color: colors.primary },
  }),
);
