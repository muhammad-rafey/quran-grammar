import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Appearance,
  I18nManager,
  View,
  useColorScheme,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import {
  defaultFontIds,
  defaultThemePreference,
  formatCount,
  getUiStrings,
  isThemePreference,
  isUiLanguage,
  parseTextSizes,
  resolveColorScheme,
  resolveTextSize,
  resolveFont,
  resolveTranslationId,
  serializeTextSizes,
  type FontRole,
  type ReadingFont,
  type TextSizes,
  type ThemePreference,
  type UiLanguage,
  type UiStrings,
} from '@quran-grammar/core';
import { reportError } from '@/state/error-reports';
import { urduTextStyle } from '@/theme/tokens';
import { ThemeContext, paletteFor, type Theme } from '@/theme/theme';
import { physicalRowDirection } from '@/theme/physical-row';
import { isFontReady, loadReadingFont } from '@/theme/font-loading';

const languageKey = 'quran-grammar:interface-language';
const readingLayoutKey = 'quran-grammar:reading-layout';
const translationKey = 'quran-grammar:translation';
const themeKey = 'quran-grammar:theme';
/** Quran and translation text sizes, JSON (see packages/core/src/text-size.ts). */
const textSizeKey = 'quran-grammar:text-size';
const fontKeys: Record<FontRole, string> = {
  quran: 'quran-grammar:quran-font',
  urdu: 'quran-grammar:urdu-font',
};
/** How long the launch screen waits for a saved non-default font before showing the default. */
const savedFontWait = 1500;

const readSettings = () =>
  AsyncStorage.multiGet([
    languageKey,
    readingLayoutKey,
    translationKey,
    fontKeys.quran,
    fontKeys.urdu,
    themeKey,
    textSizeKey,
  ]);
/** The settings as the app starts, read while the fonts load; PreferencesProvider takes them once. */
let launchSettings: ReturnType<typeof readSettings> | null = readSettings();
launchSettings.catch(() => undefined);

/** How the study screen shows each ayah. Both default to on (the word-by-word grammar layout). */
export type ReadingLayout = { grammar: boolean; translation: boolean };
const defaultReadingLayout: ReadingLayout = {
  grammar: true,
  translation: true,
};

function parseReadingLayout(value: string | null): ReadingLayout {
  if (!value) return defaultReadingLayout;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object') return defaultReadingLayout;
    const record = parsed as Record<string, unknown>;
    return {
      grammar: typeof record.grammar === 'boolean' ? record.grammar : true,
      translation: typeof record.translation === 'boolean' ? record.translation : true,
    };
  } catch {
    return defaultReadingLayout;
  }
}

/**
 * The font in use for a role: the chosen font once it is loaded. While a newly chosen font loads,
 * the previous font stays in use; if it cannot be loaded, the role default is used instead, until
 * a font is chosen again (`choice` counts those).
 */
function useActiveFont(role: FontRole, id: string, choice: number) {
  const wanted = resolveFont(role, id);
  const request = `${wanted.id}:${choice}`;
  const [state, setState] = useState(() => ({
    font: isFontReady(wanted) ? wanted : resolveFont(role, null),
    failed: null as string | null,
  }));
  const ready = state.font.id === wanted.id || isFontReady(wanted);
  const failed = state.failed === request;
  useEffect(() => {
    // Remember a font that became ready elsewhere (e.g. a Settings preview) as the previous font.
    if (ready) {
      if (state.font !== wanted) setState({ font: wanted, failed: null });
      return;
    }
    if (failed) return;
    let active = true;
    loadReadingFont(wanted).then(
      () => {
        if (active) setState({ font: wanted, failed: null });
      },
      (reason: unknown) => {
        reportError(reason, 'handled', 'font');
        if (active) setState({ font: resolveFont(role, null), failed: request });
      },
    );
    return () => {
      active = false;
    };
  }, [role, wanted, request, ready, failed, state.font]);
  return {
    font: ready ? wanted : state.font,
    loading: !ready && !failed,
    failed,
  };
}

type Interface = {
  language: UiLanguage;
  setLanguage: (language: UiLanguage) => Promise<void>;
  saveError: boolean;
  saving: boolean;
  readingLayout: ReadingLayout;
  setReadingLayout: (change: Partial<ReadingLayout>) => Promise<void>;
  readingLayoutError: boolean;
  /** The chosen ayah translation (an id from translationEditions). */
  translationId: string;
  setTranslationId: (id: string) => Promise<void>;
  translationError: boolean;
  /** Chosen font ids (registry ids, see packages/core/src/fonts.ts). */
  quranFont: string;
  urduFont: string;
  setQuranFont: (id: string) => Promise<void>;
  setUrduFont: (id: string) => Promise<void>;
  /** The fonts in use: the chosen ones once loaded (use useTypography() for text styles). */
  activeFonts: Readonly<Record<FontRole, ReadingFont>>;
  /** Roles whose chosen font is still loading / could not be loaded (the default is shown). */
  fontLoading: Readonly<Record<FontRole, boolean>>;
  fontFailed: Readonly<Record<FontRole, boolean>>;
  fontSaveError: boolean;
  /** Quran and translation text sizes (steps of textSizeSteps; useTypography() applies them). */
  textSizes: TextSizes;
  setTextSizes: (change: Partial<TextSizes>) => Promise<void>;
  textSizeError: boolean;
  ui: UiStrings;
  count: (value: number | string) => string;
  isUrdu: boolean;
  /** Interface label: the system font in English, the chosen Urdu font in Urdu. */
  labelStyle: TextStyle;
  /** labelStyle at another size; in Urdu the lineHeight is raised to what the font needs. */
  labelText: (fontSize: number, lineHeight?: number) => TextStyle;
  controlRow: ViewStyle;
};
const PreferencesContext = createContext<Interface | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [language, updateLanguage] = useState<UiLanguage>('en');
  const [readingLayout, updateReadingLayout] = useState<ReadingLayout>(defaultReadingLayout);
  const [hydrated, setHydrated] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readingLayoutError, setReadingLayoutError] = useState(false);
  const [translationId, updateTranslationId] = useState(() => resolveTranslationId(null));
  const [translationError, setTranslationError] = useState(false);
  const [fontIds, updateFontIds] = useState<Record<FontRole, string>>(defaultFontIds);
  const [fontChoice, setFontChoice] = useState(0);
  const [fontSaveError, setFontSaveError] = useState(false);
  const [textSizes, updateTextSizes] = useState<TextSizes>(() => parseTextSizes(null));
  const [textSizeError, setTextSizeError] = useState(false);
  const textSizesRef = useRef(textSizes);
  const [themePreference, updateThemePreference] =
    useState<ThemePreference>(defaultThemePreference);
  const [themeSaveError, setThemeSaveError] = useState(false);
  // System follows the device setting live (null when the platform does not report one).
  const systemScheme = useColorScheme();
  const pending = useRef(false);
  const layoutRef = useRef(defaultReadingLayout);
  useEffect(() => {
    let active = true;
    const settings = launchSettings ?? readSettings();
    launchSettings = null;
    settings
      .then(async (entries) => {
        if (!active) return;
        const saved = new Map(entries);
        const savedLanguage = saved.get(languageKey) ?? null;
        if (isUiLanguage(savedLanguage)) updateLanguage(savedLanguage);
        const savedTheme = saved.get(themeKey) ?? null;
        if (isThemePreference(savedTheme)) updateThemePreference(savedTheme);
        const layout = parseReadingLayout(saved.get(readingLayoutKey) ?? null);
        layoutRef.current = layout;
        updateReadingLayout(layout);
        updateTranslationId(resolveTranslationId(saved.get(translationKey)));
        const sizes = parseTextSizes(saved.get(textSizeKey));
        textSizesRef.current = sizes;
        updateTextSizes(sizes);
        const quran = resolveFont('quran', saved.get(fontKeys.quran));
        const urdu = resolveFont('urdu', saved.get(fontKeys.urdu));
        updateFontIds({ quran: quran.id, urdu: urdu.id });
        // A saved non-default font is loaded before the first screen (briefly), so the reader
        // does not see the text reflow from the default font; a slow or failed load falls back.
        const custom = [quran, urdu].filter((font) => !isFontReady(font));
        if (custom.length > 0) {
          await Promise.race([
            Promise.allSettled(custom.map(loadReadingFont)),
            new Promise((resolve) => setTimeout(resolve, savedFontWait)),
          ]);
        }
      })
      .catch((reason: unknown) => {
        reportError(reason, 'handled', 'preferences');
        if (active) setSaveError(true);
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const setLanguage = useCallback(async (next: UiLanguage) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setSaveError(false);
    updateLanguage(next);
    try {
      await AsyncStorage.setItem(languageKey, next);
    } catch (reason) {
      reportError(reason, 'handled', 'preferences');
      setSaveError(true);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }, []);

  const setReadingLayout = useCallback(async (change: Partial<ReadingLayout>) => {
    const next = { ...layoutRef.current, ...change };
    layoutRef.current = next;
    updateReadingLayout(next);
    setReadingLayoutError(false);
    try {
      await AsyncStorage.setItem(readingLayoutKey, JSON.stringify(next));
    } catch (reason) {
      reportError(reason, 'handled', 'preferences');
      setReadingLayoutError(true);
    }
  }, []);

  const setTranslationId = useCallback(async (id: string) => {
    const next = resolveTranslationId(id);
    updateTranslationId(next);
    setTranslationError(false);
    try {
      await AsyncStorage.setItem(translationKey, next);
    } catch (reason) {
      reportError(reason, 'handled', 'preferences');
      setTranslationError(true);
    }
  }, []);

  const setFont = useCallback(async (role: FontRole, id: string) => {
    const font = resolveFont(role, id);
    updateFontIds((current) => ({ ...current, [role]: font.id }));
    setFontChoice((value) => value + 1);
    setFontSaveError(false);
    try {
      await AsyncStorage.setItem(fontKeys[role], font.id);
    } catch (reason) {
      reportError(reason, 'handled', 'preferences');
      setFontSaveError(true);
    }
  }, []);
  const setTextSizes = useCallback(async (change: Partial<TextSizes>) => {
    const current = textSizesRef.current;
    const next: TextSizes = {
      quran: resolveTextSize(change.quran ?? current.quran),
      translation: resolveTextSize(change.translation ?? current.translation),
    };
    textSizesRef.current = next;
    updateTextSizes(next);
    setTextSizeError(false);
    try {
      await AsyncStorage.setItem(textSizeKey, serializeTextSizes(next));
    } catch (reason) {
      reportError(reason, 'handled', 'preferences');
      setTextSizeError(true);
    }
  }, []);
  const setThemePreference = useCallback(async (next: ThemePreference) => {
    updateThemePreference(next);
    setThemeSaveError(false);
    try {
      await AsyncStorage.setItem(themeKey, next);
    } catch (reason) {
      reportError(reason, 'handled', 'preferences');
      setThemeSaveError(true);
    }
  }, []);
  const scheme = resolveColorScheme(themePreference, systemScheme);
  const colors = paletteFor(scheme);
  const theme = useMemo<Theme>(
    () => ({
      scheme,
      colors,
      preference: themePreference,
      setPreference: setThemePreference,
      saveError: themeSaveError,
    }),
    [scheme, colors, themePreference, setThemePreference, themeSaveError],
  );
  // The parts the phone draws follow the chosen theme too: scroll bars, the sheets with their drag
  // handle, text menus and Android's navigation bar.
  useEffect(() => {
    Appearance.setColorScheme(themePreference === 'system' ? 'unspecified' : themePreference);
  }, [themePreference]);
  // The root view behind every screen (seen during transitions and behind the keyboard).
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors]);
  const setQuranFont = useCallback((id: string) => setFont('quran', id), [setFont]);
  const setUrduFont = useCallback((id: string) => setFont('urdu', id), [setFont]);
  const quran = useActiveFont('quran', fontIds.quran, fontChoice);
  const urdu = useActiveFont('urdu', fontIds.urdu, fontChoice);
  const quranFont = quran.font;
  const urduFont = urdu.font;

  // One stable value per preference change, so memoized study cards can rely on referential equality.
  const value = useMemo<Interface>(() => {
    const isUrdu = language === 'ur';
    const labelStyle: TextStyle = {
      color: colors.ink,
      ...(isUrdu ? urduTextStyle(urduFont, 16, 28) : { fontSize: 16, lineHeight: 24 }),
      textAlign: isUrdu ? 'right' : 'left',
      writingDirection: isUrdu ? 'rtl' : 'ltr',
    };
    const labelSizes = new Map<string, TextStyle>([['16', labelStyle]]);
    const labelText = (fontSize: number, lineHeight?: number) => {
      const key = lineHeight === undefined ? `${fontSize}` : `${fontSize}/${lineHeight}`;
      let style = labelSizes.get(key);
      if (!style) {
        style = {
          ...labelStyle,
          ...(isUrdu
            ? urduTextStyle(urduFont, fontSize, lineHeight ?? 28)
            : {
                fontSize,
                ...(lineHeight === undefined ? null : { lineHeight }),
              }),
        };
        labelSizes.set(key, style);
      }
      return style;
    };
    return {
      language,
      setLanguage,
      saveError,
      saving,
      readingLayout,
      setReadingLayout,
      readingLayoutError,
      translationId,
      setTranslationId,
      translationError,
      ui: getUiStrings(language),
      count: (input: number | string) => formatCount(input, language),
      isUrdu,
      quranFont: fontIds.quran,
      urduFont: fontIds.urdu,
      setQuranFont,
      setUrduFont,
      activeFonts: { quran: quranFont, urdu: urduFont },
      fontLoading: { quran: quran.loading, urdu: urdu.loading },
      fontFailed: { quran: quran.failed, urdu: urdu.failed },
      fontSaveError,
      textSizes,
      setTextSizes,
      textSizeError,
      labelStyle,
      labelText,
      controlRow: {
        flexDirection: physicalRowDirection(isUrdu, I18nManager.isRTL),
        alignItems: 'center',
        gap: 10,
      },
    };
  }, [
    language,
    setLanguage,
    saveError,
    saving,
    readingLayout,
    setReadingLayout,
    readingLayoutError,
    translationId,
    setTranslationId,
    translationError,
    fontIds,
    setQuranFont,
    setUrduFont,
    quranFont,
    urduFont,
    quran.loading,
    urdu.loading,
    quran.failed,
    urdu.failed,
    fontSaveError,
    textSizes,
    setTextSizes,
    textSizeError,
    colors,
  ]);

  if (!hydrated)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  return (
    <ThemeContext value={theme}>
      <PreferencesContext value={value}>{children}</PreferencesContext>
    </ThemeContext>
  );
}

/** The interface language, or null outside PreferencesProvider (the error screen can be there). */
export function useChosenLanguage(): UiLanguage | null {
  return use(PreferencesContext)?.language ?? null;
}

export function useInterface() {
  const preferences = use(PreferencesContext);
  if (!preferences) throw new Error('useInterface requires PreferencesProvider');
  return preferences;
}
