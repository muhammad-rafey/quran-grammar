import { memo, useMemo, useRef, useState, type ComponentProps } from 'react';
import { BottomSheet, RNHostView } from '@expo/ui';
import { FlatList, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatCount,
  getJuzForAyah,
  getJuzStartAyah,
  getSurahTitle,
  juzCatalog,
  searchSurahs,
  surahCatalog,
} from '@quran-grammar/core';
import { AppIcon } from '@/components/app-icon';
import { SearchField } from '@/components/search-field';
import { Label } from '@/components/study-ui';
import { Text, maxControlScale, useFontScale } from '@/components/text';
import { useInterface } from '@/state/preferences-provider';
import { lineEndSlack, radius, spacing } from '@/theme/tokens';
import { themed, useTheme } from '@/theme/theme';
import { useTypography } from '@/theme/typography';

export type BrowseMode = 'surah' | 'juz';
export type PickerKind = 'chapter' | 'ayah' | null;
type PickerEntry = {
  number: number;
  title: string;
  /** Meaning and ayah count, the transliteration in Urdu, or a juz's chapters. */
  subtitle: string;
  /** The Arabic name beside an English title; empty when the title is already Arabic. */
  arabic: string;
} & (
  | { kind: 'surah'; parentJuz?: number; startAyah: number; jumpAyah?: number }
  | { kind: 'juz'; parentJuz?: never }
);

type StudyPickerProps = {
  kind: PickerKind;
  mode: BrowseMode;
  ayah: number;
  ayahCount: number;
  surah: number;
  onMode: (mode: BrowseMode) => void;
  onClose: () => void;
  onChooseAyah: (ayah: number) => void;
  /** startAyah is the chapter's first ayah inside the chosen juz, a searched ayah, or 1. */
  onChooseSurah: (surah: number, startAyah: number) => void;
};

type SheetModifiers = NonNullable<ComponentProps<typeof BottomSheet>['modifiers']>;

/**
 * iOS: the sheet background as a SwiftUI `presentationBackground` modifier that both native
 * shapes of it can read. `containerColor` sends only `style`, which older @expo/ui natives (such as
 * the one built into Expo Go 57.0.9) do not know: they expect `color`, so the sheet stayed white
 * and, in the dark theme, its light text was unreadable. The lists run on to the bottom edge, under
 * the home bar. Plain objects rather than the `@expo/ui/swift-ui/modifiers` helpers, whose module
 * loads the SwiftUI native module.
 */
const sheetModifiers = themed((colors): SheetModifiers | undefined =>
  Platform.OS === 'ios'
    ? [
        {
          $type: 'presentationBackground',
          color: colors.background,
          style: { type: 'color', color: colors.background },
        },
        { $type: 'ignoreSafeArea', regions: 'container', edges: 'bottom' },
      ]
    : undefined,
);

/** Space below the last row. iOS adds the home bar's height to it by itself. */
function useListEnd(): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'ios' ? spacing.xl : Math.max(insets.bottom, spacing.lg) + spacing.xl;
}

/**
 * Android: with the keyboard open, a list takes every touch that no row takes, to close the keyboard.
 * In a sheet React Native never hears that the system's Back gesture ended such a touch (a fault of
 * @expo/ui), and the next tap on the page behind the sheet did nothing.
 */
const isAndroid = Platform.OS === 'android';

/** The lists reach the sheet's edges, so that their scroll bar does too. */
const listSides = { marginHorizontal: -spacing.xl } as const;
const listSidePadding = { paddingHorizontal: spacing.xl } as const;

const rowPadding = spacing.sm;
const rowTextGap = 2;
/** Line height of an English row's second line, which can wrap once on narrow phones. */
const englishDetailLine = 16;

export function StudyPicker(props: StudyPickerProps) {
  const { colors } = useTheme();
  // The native sheet shows its content until it has slid away, so a closing picker keeps what it
  // showed. Every opening starts afresh, and nothing is built before the first one.
  const open = props.kind !== null;
  const [shown, setShown] = useState({ props, open: false, openings: 0 });
  if (open ? shown.props !== props : shown.open)
    setShown({
      props: open ? props : shown.props,
      open,
      openings: shown.openings + (open && !shown.open ? 1 : 0),
    });
  return (
    <BottomSheet
      isPresented={open}
      onDismiss={props.onClose}
      snapPoints={['full']}
      containerColor={colors.background}
      modifiers={sheetModifiers(colors)}
      contentPadding={0}
      testID="lesson-picker"
    >
      {shown.openings > 0 ? <PickerContent key={shown.openings} {...shown.props} /> : null}
    </BottomSheet>
  );
}

// On iOS the closed sheet keeps its content, which would be drawn anew at every ayah the reader passes.
const PickerContent = memo(function PickerContent({
  kind,
  mode,
  ayah,
  ayahCount,
  surah,
  onMode,
  onClose,
  onChooseAyah,
  onChooseSurah,
}: StudyPickerProps) {
  const { ui, count, isUrdu, language, labelStyle, labelText, controlRow } = useInterface();
  const { colors } = useTheme();
  const typography = useTypography();
  const { height, width } = useWindowDimensions();
  const fontScale = useFontScale();
  const listEnd = useListEnd();
  // The native sheet sizes the host; fill it so the list never stops short of the sheet edge.
  const [hostHeight, setHostHeight] = useState(0);
  const [listHeight, setListHeight] = useState(0);
  const [query, setQuery] = useState('');
  // A search starts at the top of its results, not where the list opened.
  const [searched, setSearched] = useState(false);
  const listRef = useRef<FlatList<PickerEntry>>(null);
  const selectedJuz = (
    getJuzForAyah(surah, ayah) ?? juzCatalog.find((item) => item.surahNumbers.includes(surah))
  )?.number;
  const [expandedJuz, setExpandedJuz] = useState<number | undefined>(selectedJuz);
  const searching = mode === 'surah' && query.trim() !== '';
  const results = useMemo(() => searchSurahs(mode === 'surah' ? query : ''), [mode, query]);
  const entries = useMemo((): PickerEntry[] => {
    const surahEntry = (
      number: number,
      detail: string | undefined,
      startAyah: number,
      extra: { parentJuz?: number; jumpAyah?: number } = {},
    ): PickerEntry => {
      const item = surahCatalog[number - 1]!;
      const ayahs = detail ?? `${count(item.ayahCount)} ${ui.ayahs}`;
      return {
        kind: 'surah',
        number,
        title: getSurahTitle(number, language),
        // U+200F around the Latin name: before it, Android runs the line from right to left; after it,
        // the count's digits do not join it («۷ ،Al-Fatihah آیات»).
        subtitle: isUrdu
          ? `\u200F${item.nameEnglish}\u200F${ui.separator}${ayahs}`
          : `${item.meaningEnglish}${ui.separator}${ayahs}`,
        arabic: isUrdu ? '' : item.nameArabic,
        startAyah,
        ...extra,
      };
    };
    if (kind === 'ayah') return [];
    if (mode === 'surah')
      return results.map((result) =>
        surahEntry(result.surah.number, undefined, result.ayah ?? 1, {
          jumpAyah: result.ayah,
        }),
      );
    return juzCatalog.flatMap((item): PickerEntry[] => {
      const names = item.surahNumbers.map((number) => getSurahTitle(number, language));
      return [
        {
          kind: 'juz',
          number: item.number,
          title: `${ui.juz} ${count(item.number)}`,
          subtitle: names.length > 2 ? `${names[0]} – ${names.at(-1)}` : names.join(ui.separator),
          arabic: '',
        },
        ...(expandedJuz === item.number
          ? item.ranges.map((range) =>
              surahEntry(
                range.surah,
                `${ui.ayahRange} ${count(range.firstAyah)}–${count(range.lastAyah)}`,
                getJuzStartAyah(item.number, range.surah),
                { parentJuz: item.number },
              ),
            )
          : []),
      ];
    });
  }, [kind, mode, results, expandedJuz, isUrdu, language, ui, count]);
  const changeQuery = (value: string) => {
    setQuery(value);
    setSearched(true);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };
  // Every row is as tall as the tallest, so that the list can open at any of them.
  const titleStyle = labelText(16);
  const detailStyle = isUrdu ? labelText(12) : labelText(12, englishDetailLine);
  const detailLines = isUrdu ? 1 : 2;
  const rowHeight = Math.max(
    72,
    Math.ceil(
      ((titleStyle.lineHeight ?? 0) + detailLines * (detailStyle.lineHeight ?? 0)) *
        Math.min(fontScale, maxControlScale),
    ) +
      rowTextGap +
      2 * rowPadding +
      1,
  );
  // Open at the current Surah or juz with one row above it, but never past the last screenful. Rows
  // that open above the juz do not count: the list would jump away from the one just tapped.
  const currentRow =
    mode === 'juz' ? (selectedJuz ?? 1) - 1 : entries.findIndex((item) => item.number === surah);
  const firstRow = searched
    ? 0
    : Math.max(0, Math.min(currentRow - 1, entries.length - Math.floor(listHeight / rowHeight)));

  // On a short screen the keyboard would hide every result: there the choice between Surah and juz
  // stands in the place of the title.
  const short = height < 700;
  const browse =
    kind === 'chapter' ? (
      <View
        accessibilityRole="tablist"
        style={{
          ...controlRow,
          borderRadius: radius.pill,
          backgroundColor: colors.wash,
          padding: spacing.xs,
        }}
      >
        {(['surah', 'juz'] as const).map((item) => (
          <Pressable
            key={item}
            testID={`browse-${item}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === item }}
            onPress={() => {
              setQuery('');
              setSearched(false);
              onMode(item);
            }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 48,
              justifyContent: 'center',
              borderRadius: radius.pill,
              backgroundColor: mode === item ? colors.primary : colors.transparent,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text
              control
              style={[
                labelStyle,
                {
                  textAlign: 'center',
                  color: mode === item ? colors.onPrimary : colors.primary,
                  fontWeight: '600',
                },
              ]}
            >
              {ui[item]}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null;

  return (
    <RNHostView onLayout={(event) => setHostHeight(event.nativeEvent.layout.height)}>
      <View
        style={{
          height: hostHeight > 0 ? hostHeight : height * 0.8,
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.lg,
          // The content paints its own background too, so its text keeps its contrast even where
          // the native sheet background is not applied.
          backgroundColor: colors.background,
        }}
      >
        <View
          style={{
            ...controlRow,
            justifyContent: 'space-between',
            gap: spacing.md,
            paddingBottom: spacing.lg,
          }}
        >
          {browse && short ? (
            <View style={{ flex: 1 }}>{browse}</View>
          ) : (
            <Label control style={{ flex: 1, fontSize: 22, fontWeight: '700' }}>
              {kind === 'ayah' ? ui.selectAyah : mode === 'surah' ? ui.selectSurah : ui.selectJuz}
            </Label>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ui.close}
            onPress={onClose}
            testID="picker-close"
            style={{
              width: 48,
              height: 48,
              borderRadius: radius.pill,
              backgroundColor: colors.wash,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppIcon name="close" />
          </Pressable>
        </View>
        {browse && !short ? <View style={{ paddingBottom: spacing.lg }}>{browse}</View> : null}
        {kind === 'chapter' && mode === 'surah' && (
          <View style={{ marginBottom: spacing.md }}>
            <SearchField
              testID="surah-search"
              label={ui.searchSurahLabel}
              placeholder={ui.searchSurah}
              value={query}
              onChangeText={changeQuery}
              onSubmitEditing={() => {
                const first = searching ? results[0] : undefined;
                if (first) onChooseSurah(first.surah.number, first.ayah ?? 1);
              }}
            />
          </View>
        )}
        {kind === 'ayah' ? (
          <AyahGrid
            ayah={ayah}
            ayahCount={ayahCount}
            bottomPadding={listEnd}
            onChooseAyah={onChooseAyah}
          />
        ) : (
          <View
            style={{ flex: 1 }}
            onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}
          >
            {listHeight > 0 && (
              <FlatList
                ref={listRef}
                style={[{ flex: 1 }, listSides]}
                data={entries}
                key={`${kind}-${mode}`}
                keyExtractor={(item) => `${item.kind}-${item.parentJuz ?? 0}-${item.number}`}
                getItemLayout={(_, index) => ({
                  length: rowHeight,
                  offset: rowHeight * index,
                  index,
                })}
                initialScrollIndex={firstRow}
                initialNumToRender={Math.ceil(listHeight / rowHeight) + 1}
                maxToRenderPerBatch={16}
                windowSize={9}
                keyboardShouldPersistTaps="handled"
                disableScrollViewPanResponder={isAndroid}
                keyboardDismissMode="on-drag"
                contentInsetAdjustmentBehavior="automatic"
                contentContainerStyle={[{ paddingBottom: listEnd }, listSidePadding]}
                ListEmptyComponent={
                  <View
                    testID="surah-no-match"
                    style={{ paddingVertical: spacing.xl, gap: spacing.xs }}
                  >
                    <Label style={{ textAlign: 'center', fontWeight: '600' }}>
                      {ui.noSurahMatch}
                    </Label>
                    <Label muted style={{ textAlign: 'center', fontSize: 13 }}>
                      {ui.surahSearchHelp}
                    </Label>
                  </View>
                }
                renderItem={({ item, index }) => {
                  const selected = item.kind === 'surah' && item.number === surah;
                  const suggested = searching && index === 0;
                  const groupExpanded = item.kind === 'juz' && expandedJuz === item.number;
                  return (
                    <Pressable
                      testID={`choose-${item.kind}-${item.number}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.title}${item.arabic ? `, ${item.arabic}` : ''}, ${item.subtitle}${item.kind === 'surah' && item.jumpAyah ? `, ${ui.ayah} ${count(item.jumpAyah)}` : ''}`}
                      accessibilityState={{
                        selected,
                        ...(item.kind === 'juz' ? { expanded: groupExpanded } : {}),
                      }}
                      onPress={() => {
                        if (item.kind === 'surah') onChooseSurah(item.number, item.startAyah);
                        else setExpandedJuz(groupExpanded ? undefined : item.number);
                      }}
                      style={({ pressed }) => ({
                        ...controlRow,
                        height: rowHeight,
                        gap: spacing.md,
                        borderBottomWidth: 1,
                        borderColor: colors.border,
                        paddingVertical: rowPadding,
                        paddingHorizontal: item.parentJuz || suggested ? spacing.sm : 0,
                        backgroundColor:
                          item.parentJuz || suggested ? colors.mint : colors.transparent,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: radius.md,
                          backgroundColor: selected ? colors.lime : colors.wash,
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      >
                        <Label
                          control
                          style={{
                            color: colors.primary,
                            fontWeight: '600',
                            textAlign: 'center',
                          }}
                        >
                          {count(item.number)}
                        </Label>
                      </View>
                      <View style={{ flex: 1, gap: rowTextGap }}>
                        <Text
                          control
                          style={[titleStyle, { color: colors.ink, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {item.title}
                          {lineEndSlack}
                        </Text>
                        <Text
                          control
                          style={[detailStyle, { color: colors.muted }]}
                          numberOfLines={detailLines}
                        >
                          {item.subtitle}
                          {lineEndSlack}
                        </Text>
                      </View>
                      {/* On a narrow screen "Ayah 255" takes the room of the Arabic name. */}
                      {item.arabic && !(item.kind === 'surah' && item.jumpAyah && width < 380) ? (
                        <Text
                          control
                          style={[typography.small, { maxWidth: 120, color: colors.ink }]}
                        >
                          {item.arabic}
                          {lineEndSlack}
                        </Text>
                      ) : null}
                      {item.kind === 'surah' && item.jumpAyah ? (
                        <View
                          style={{
                            borderRadius: radius.pill,
                            backgroundColor: colors.primary,
                            paddingHorizontal: spacing.sm,
                            paddingVertical: 2,
                          }}
                        >
                          <Text
                            control
                            style={[labelText(12), { color: colors.onPrimary, fontWeight: '600' }]}
                          >
                            {ui.ayah} {count(item.jumpAyah)}
                            {lineEndSlack}
                          </Text>
                        </View>
                      ) : null}
                      {item.kind === 'juz' ? (
                        <View
                          style={{
                            transform: [{ rotate: groupExpanded ? '180deg' : '0deg' }],
                          }}
                        >
                          <AppIcon name="down" size={18} />
                        </View>
                      ) : selected ? (
                        <AppIcon name="check" color={colors.primary} size={18} />
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        )}
      </View>
    </RNHostView>
  );
});

const gridGap = spacing.sm;
const minCellSize = 52;
const maxCellHeight = 64;
const maxGridColumns = 12;

/** ASCII digits of a typed ayah number; Urdu (۰-۹) and Arabic-Indic (٠-٩) digits are accepted. */
function ayahSearchDigits(input: string): string {
  return formatCount(input, 'en').replace(/[^0-9]/g, '');
}

/** Ayahs whose number starts with the typed digits: "1" gives 1, 10-19 and 100-199. */
function matchingAyahs(ayahCount: number, digits: string): number[] {
  const all = Array.from({ length: ayahCount }, (_, i) => i + 1);
  return digits ? all.filter((number) => String(number).startsWith(digits)) : all;
}

function AyahGrid({
  ayah,
  ayahCount,
  bottomPadding,
  onChooseAyah,
}: {
  ayah: number;
  ayahCount: number;
  bottomPadding: number;
  onChooseAyah: (ayah: number) => void;
}) {
  const { ui, count, controlRow } = useInterface();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState(false);
  const [grid, setGrid] = useState({ width: 0, height: 0 });
  const { width } = grid;
  const listRef = useRef<FlatList<number>>(null);
  const digits = ayahSearchDigits(query);
  const ayahs = useMemo(() => matchingAyahs(ayahCount, digits), [ayahCount, digits]);
  const exact = digits && String(Number(digits)) === digits ? Number(digits) : 0;
  const exactValid = exact >= 1 && exact <= ayahCount;

  // No sheet is too narrow for two columns, but it can be measured so while it opens. The grid waits
  // for its real width: a FlatList with a columnWrapperStyle throws when it has a single column.
  const fitting = Math.floor((width + gridGap) / (minCellSize + gridGap));
  const columns = fitting < 2 ? 0 : Math.min(maxGridColumns, fitting);
  const cellWidth = columns > 0 ? (width - gridGap * (columns - 1)) / columns : 0;
  const cellHeight = Math.min(maxCellHeight, Math.max(minCellSize, Math.round(cellWidth)));
  const rowHeight = cellHeight + gridGap;
  // Open with the current ayah's row near the top (one row of context above it), but never past
  // the last screenful so short surahs and late ayahs do not open on blank space.
  const lastStartRow =
    columns > 0
      ? Math.max(0, Math.ceil(ayahCount / columns) - Math.floor(grid.height / rowHeight))
      : 0;
  const initialRow =
    columns > 0 ? Math.min(lastStartRow, Math.max(0, Math.floor((ayah - 1) / columns) - 1)) : 0;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ marginBottom: spacing.lg }}>
        <SearchField
          testID="ayah-search"
          label={ui.searchAyah}
          placeholder={ui.searchAyah}
          value={query}
          onChangeText={(value) => {
            // Keep only digits (any script) and show them in the interface's numerals.
            setQuery(count(value.replace(/[^0-9۰-۹٠-٩]/g, '')));
            setSearched(true);
            listRef.current?.scrollToOffset({ offset: 0, animated: false });
          }}
          onSubmitEditing={() => {
            if (exactValid) onChooseAyah(exact);
          }}
          keyboardType="number-pad"
          returnKeyType="go"
          // The most digits of any Surah: a number past the end of a short one says so.
          maxLength={3}
        />
      </View>
      <View style={{ flex: 1 }} onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          setGrid((current) =>
            current.width === w && current.height === h ? current : { width: w, height: h },
          );
        }}>
        {columns > 0 && (
          <FlatList
            ref={listRef}
            key={`ayah-grid-${columns}`}
            style={[{ flex: 1 }, listSides]}
            data={ayahs}
            numColumns={columns}
            keyExtractor={(number) => String(number)}
            getItemLayout={(_, index) => ({
              length: rowHeight,
              offset: rowHeight * index,
              index,
            })}
            initialScrollIndex={searched ? 0 : initialRow}
            initialNumToRender={Math.ceil(800 / rowHeight) + 2}
            keyboardShouldPersistTaps="handled"
            disableScrollViewPanResponder={isAndroid}
            keyboardDismissMode="on-drag"
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={[{ paddingBottom: bottomPadding }, listSidePadding]}
            columnWrapperStyle={{
              flexDirection: controlRow.flexDirection,
              gap: gridGap,
              height: rowHeight,
              alignItems: 'flex-start',
            }}
            ListEmptyComponent={
              <View testID="ayah-no-match" style={{ paddingVertical: spacing.xl }}>
                <Label muted style={{ textAlign: 'center' }}>
                  {ui.noAyahMatch}
                </Label>
              </View>
            }
            renderItem={({ item: number }) => {
              const selected = number === ayah;
              const highlighted = selected || (exactValid && number === exact);
              return (
                <Pressable
                  testID={`ayah-cell-${number}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${ui.ayah} ${count(number)}`}
                  accessibilityState={{ selected }}
                  onPress={() => onChooseAyah(number)}
                  style={({ pressed }) => ({
                    width: cellWidth,
                    height: cellHeight,
                    borderRadius: radius.sm,
                    borderCurve: 'continuous',
                    borderWidth: 2,
                    borderColor: highlighted ? colors.primary : colors.transparent,
                    backgroundColor: selected ? colors.lime : colors.wash,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Label
                    control
                    style={{
                      color: colors.primary,
                      fontWeight: selected ? '700' : '600',
                      textAlign: 'center',
                    }}
                  >
                    {count(number)}
                  </Label>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </View>
  );
}
