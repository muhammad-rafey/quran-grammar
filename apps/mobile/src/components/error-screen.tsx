import { use, useEffect } from 'react';
import { Pressable, ScrollView, View, useColorScheme } from 'react-native';
import { usePathname, useRouter, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { getUiStrings, type UiLanguage } from '@quran-grammar/core';
import { Text } from '@/components/text';
import { reportError } from '@/state/error-reports';
import { useChosenLanguage } from '@/state/preferences-provider';
import { keepReadingPlace } from '@/state/reading-place';
import { useStudy } from '@/state/study-provider';
import { raisedEdge } from '@/theme/raised-edge';
import { ThemeContext, paletteFor } from '@/theme/theme';

/**
 * Shown instead of a screen that could not be drawn, or of the whole app when it could not start.
 * It must work when everything else has failed, so it uses system fonts and no provider: without a
 * known interface language it speaks both.
 */
export function ErrorScreen({
  error,
  retry,
  leave,
}: {
  error: unknown;
  retry: () => unknown;
  /** The way out when trying again does not help. */
  leave?: { label: 'returnToStudy' | 'openFatihah'; onPress: () => void };
}) {
  const language = useChosenLanguage();
  const theme = use(ThemeContext);
  const systemScheme = useColorScheme();
  const colors = theme?.colors ?? paletteFor(systemScheme === 'dark' ? 'dark' : 'light');
  const languages: readonly UiLanguage[] = language ? [language] : ['en', 'ur'];
  const button = (label: string, onPress: () => unknown, quiet: boolean) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => void onPress()}
      style={({ pressed }) => ({
        paddingHorizontal: 20,
        paddingVertical: 10,
        justifyContent: 'center',
        borderRadius: 16,
        ...raisedEdge(pressed, 4, { minHeight: 52 }),
        borderColor: quiet ? colors.edge : colors.primaryEdge,
        backgroundColor: quiet ? colors.wash : colors.primary,
      })}
    >
      <Text
        style={{
          fontSize: 17,
          lineHeight: 30,
          fontWeight: '600',
          textAlign: 'center',
          color: quiet ? colors.primary : colors.onPrimary,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  useEffect(() => {
    // The app may have failed before anything else ended the launch screen.
    SplashScreen.hide();
    reportError(error, 'screen');
  }, [error]);
  return (
    <ScrollView
      testID="error-screen"
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        width: '100%',
        maxWidth: 520,
        alignSelf: 'center',
        padding: 26,
        paddingVertical: 60,
        gap: 24,
      }}
    >
      {languages.map((id) => {
        const ui = getUiStrings(id);
        const writingDirection = id === 'ur' ? 'rtl' : 'ltr';
        return (
          <View key={id} style={{ gap: 8 }}>
            <Text
              accessibilityRole="header"
              style={{
                writingDirection,
                fontSize: 22,
                lineHeight: 38,
                fontWeight: '700',
                textAlign: 'center',
                color: colors.ink,
              }}
            >
              {ui.crashTitle}
            </Text>
            <Text
              style={{
                writingDirection,
                fontSize: 16,
                lineHeight: 28,
                textAlign: 'center',
                color: colors.muted,
              }}
            >
              {ui.crashHelp}
            </Text>
          </View>
        );
      })}
      <View style={{ gap: 12 }}>
        {button(languages.map((id) => getUiStrings(id).retry).join('  ·  '), retry, false)}
        {leave
          ? button(
              languages.map((id) => getUiStrings(id)[leave.label]).join('  ·  '),
              leave.onPress,
              true,
            )
          : null}
      </View>
    </ScrollView>
  );
}

/** One screen failed; the rest of the app still works, so the reader can also leave it. */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const router = useRouter();
  const home = usePathname() === '/';
  const { focusWord } = useStudy();
  const returnToStudy = () => (router.canGoBack() ? router.dismissAll() : router.replace('/'));
  // The study screen opens at the reader's ayah: if that is what fails, it would fail again.
  const openFatihah = () => {
    keepReadingPlace({ surah: 1, ayah: 1 });
    focusWord(1, 1, null);
    void retry();
  };
  return (
    <ErrorScreen
      error={error}
      retry={retry}
      leave={
        home
          ? { label: 'openFatihah', onPress: openFatihah }
          : { label: 'returnToStudy', onPress: returnToStudy }
      }
    />
  );
}
