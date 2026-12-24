import { useEffect } from 'react';
import { ActivityIndicator, Platform, View, useColorScheme } from 'react-native';
import { usePathname, type ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorScreen, ScreenErrorBoundary } from '@/components/error-screen';
import { FontScaleProvider } from '@/components/text';
import { getRepository } from '@/data/repository';
import { setReportedScreen, startErrorReports } from '@/state/error-reports';
import { readingPlace } from '@/state/reading-place';
import { StudyProvider, useStudy } from '@/state/study-provider';
import { PreferencesProvider, useInterface } from '@/state/preferences-provider';
import { paletteFor, useTheme } from '@/theme/theme';
import { useStartupFonts } from '@/theme/font-loading';

startErrorReports();

// The launch screen stays up until there is something to read (see LaunchEnd), but never for long.
SplashScreen.preventAutoHideAsync().catch(() => undefined);
// Android fades it out, by default for so long (0.4s) that the finished page has to wait.
SplashScreen.setOptions({ duration: 150 });
setTimeout(SplashScreen.hide, 5000);

// The database opens while the fonts and settings load, so the chapter is there with them.
// StudyProvider asks for the same chapter and reports a failure.
getRepository()
  .then((repository) => repository.getStudy(readingPlace().surah))
  .catch(() => undefined);

export const unstable_settings = {
  initialRouteName: 'index',
  // One failing screen is replaced by the error screen; the others keep working.
  screenErrorBoundary: ScreenErrorBoundary,
};

/** A failure outside every screen, e.g. in a provider. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorScreen error={error} retry={retry} />;
}

export default function Layout() {
  // Only the default Quran and Urdu fonts block the first screen; a chosen font is loaded on
  // demand by PreferencesProvider (see theme/font-loading.ts).
  const { ready, error, retry } = useStartupFonts();
  // Before the saved theme is read, the launch screen follows the device setting.
  const colors = paletteFor(useColorScheme() === 'dark' ? 'dark' : 'light');
  if (error) return <ErrorScreen error={error} retry={retry} />;
  if (!ready)
    return (
      <View
        style={{
          flex: 1,
          padding: 24,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  return (
    <SafeAreaProvider>
      <FontScaleProvider>
        <PreferencesProvider>
          <StudyProvider>
            <ReportedRoute />
            <LaunchEnd />
            <AppStack />
          </StudyProvider>
        </PreferencesProvider>
      </FontScaleProvider>
    </SafeAreaProvider>
  );
}

/** Tells error reports which screen is open; its own component, so a navigation redraws nothing. */
function ReportedRoute() {
  const route = usePathname();
  useEffect(() => setReportedScreen({ route }), [route]);
  return null;
}

/**
 * Ends the launch screen with the first chapter in place. When that takes longer, as on the first
 * launch on Android, which unpacks the database, the app appears and shows that it is loading.
 */
function LaunchEnd() {
  const { loading } = useStudy();
  useEffect(() => {
    if (!loading) {
      SplashScreen.hide();
      return;
    }
    const timer = setTimeout(SplashScreen.hide, 600);
    return () => clearTimeout(timer);
  }, [loading]);
  return null;
}

function AppStack() {
  const { ui, isUrdu, activeFonts } = useInterface();
  const { colors, scheme } = useTheme();
  const { left, right } = useSafeAreaInsets();
  return (
    <>
      {/* Dark status bar icons on the light theme, light icons on the dark theme. */}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* Android: the buttons below the app, on a strip that the splash screen's theme turned off. */}
      <NavigationBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.paper },
          headerTintColor: colors.primary,
          headerTitleStyle: {
            fontFamily: isUrdu ? activeFonts.urdu.family : undefined,
            fontSize: 20,
          },
          headerShadowVisible: false,
          // The side margins keep a landscape screen clear of the notch and of Android's navigation
          // buttons.
          contentStyle: {
            backgroundColor: colors.background,
            paddingLeft: left,
            paddingRight: right,
          },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        {/* The study screen sets its own margins: with margins around it, Expo Go looks for the
            buttons in its picker sheet too far to the right. */}
        <Stack.Screen
          name="index"
          options={{
            title: ui.study,
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        />
        {/* iOS opens a word as a sheet with the usual "Close" at its top. The other pages, and the
            word on Android, draw their own top bar with a large Back button (components/back-bar.tsx)
            instead of the native header's small arrow; the iOS edge swipe still pops them. */}
        <Stack.Screen
          name="word/[id]"
          options={{
            title: ui.wordStudy,
            presentation: 'modal',
            headerShown: Platform.OS === 'ios',
          }}
        />
        <Stack.Screen name="topic/[id]" options={{ title: ui.grammarTopics, headerShown: false }} />
        <Stack.Screen
          name="practice/[topicId]"
          options={{ title: ui.practiceGrammar, headerShown: false }}
        />
        <Stack.Screen
          name="quick-practice"
          options={{ title: ui.quickPractice, headerShown: false }}
        />
        <Stack.Screen name="privacy" options={{ title: ui.privacyPolicy, headerShown: false }} />
        <Stack.Screen name="support" options={{ title: ui.support, headerShown: false }} />
        <Stack.Screen name="+not-found" options={{ title: ui.pageNotFound, headerShown: false }} />
      </Stack>
    </>
  );
}
