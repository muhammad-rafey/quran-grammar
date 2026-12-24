import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  View,
  type TextStyle,
} from 'react-native';
import type { ReactNode } from 'react';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { InlineText, Text, useScaledSize } from '@/components/text';
import { useStudy } from '@/state/study-provider';
import { useInterface } from '@/state/preferences-provider';
import { raisedEdge } from '@/theme/raised-edge';
import { cardStyle, latinInUrdu, lineEndSlack } from '@/theme/tokens';
import { themed, useTheme } from '@/theme/theme';
import { useTypography } from '@/theme/typography';

export function Action({
  children,
  onPress,
  disabled = false,
  quiet = false,
  onTint = false,
  control,
  label,
  testID,
}: {
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  quiet?: boolean;
  /** A quiet button on a tinted card, where its usual tint would not show. */
  onTint?: boolean;
  /** It shares its row with others (see Text). */
  control?: boolean;
  label?: string;
  testID?: string;
}) {
  const { labelStyle } = useInterface();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        paddingHorizontal: 16,
        paddingVertical: 9,
        borderRadius: 16,
        ...raisedEdge(pressed, 4, { minHeight: 46 }),
        borderColor: quiet ? colors.edge : colors.primaryEdge,
        backgroundColor: !quiet ? colors.primary : onTint ? colors.paper : colors.wash,
        opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
        justifyContent: 'center',
      })}
    >
      <Text
        control={control}
        style={[
          labelStyle,
          { textAlign: 'center', color: quiet ? colors.primary : colors.onPrimary },
        ]}
      >
        {children}
        {lineEndSlack}
      </Text>
    </Pressable>
  );
}

export function Label({
  children,
  muted = false,
  control,
  oneLine = false,
  style,
}: {
  children: ReactNode;
  muted?: boolean;
  /** The label of a control that shares its row with others (see Text). */
  control?: boolean;
  /** Stays on one line, in smaller type if it has to: a long name would break inside the word. */
  oneLine?: boolean;
  style?: TextStyle;
}) {
  const { labelText, isUrdu } = useInterface();
  const { colors } = useTheme();
  // The size goes through labelText so Urdu text gets a lineHeight its font needs.
  const { fontSize = muted ? 14 : 16, lineHeight, ...rest } = style ?? {};
  const size = labelText(fontSize, lineHeight);
  // iOS compares the height as well: a text with a line height of its own stays as tall in smaller
  // type, so it would end up in 4pt. A Latin text gets padding instead (the system font is 1.2 em
  // tall). Urdu needs its line height, and its names are short enough without this.
  const ios = Platform.OS === 'ios';
  const shrinks = oneLine && !(ios && isUrdu);
  const ownHeight = shrinks &&
    ios &&
    size.lineHeight !== undefined && {
      lineHeight: undefined,
      paddingVertical: (size.lineHeight - 1.2 * fontSize) / 2,
    };
  return (
    <Text
      control={control}
      style={[size, muted && { color: colors.muted }, ownHeight, rest]}
      {...(oneLine && { numberOfLines: 1 })}
      {...(shrinks && { adjustsFontSizeToFit: true, minimumFontScale: 0.6 })}
    >
      {children}
      {lineEndSlack}
    </Text>
  );
}

export function Paragraph({
  children,
  muted = false,
  translation = false,
  style,
}: {
  children: ReactNode;
  muted?: boolean;
  /** An ayah translation: sized by the reader's translation text size (Settings → Text size). */
  translation?: boolean;
  style?: TextStyle;
}) {
  const typography = useTypography();
  const base = translation
    ? muted
      ? typography.translationSmall
      : typography.translation
    : muted
      ? typography.small
      : typography.body;
  return (
    <Text selectable style={typography.safe([base, style])}>
      {children}
      {lineEndSlack}
    </Text>
  );
}

/** The title of a tab, at the top of its page. */
export function PageTitle({ children }: { children: string }) {
  const { labelText, isUrdu } = useInterface();
  return (
    <Text
      accessibilityRole="header"
      style={[labelText(24, isUrdu ? 40 : 32), { fontWeight: '700' }]}
    >
      {children}
      {lineEndSlack}
    </Text>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const { labelText } = useInterface();
  const { colors } = useTheme();
  return (
    <View style={cardStyle(colors)}>
      <Text accessibilityRole="header" style={[labelText(18), { fontWeight: '600' }]}>
        {title}
        {lineEndSlack}
      </Text>
      {children}
    </View>
  );
}

export function DataStatus() {
  const { error, loading, retry } = useStudy();
  const { ui, labelStyle, controlRow } = useInterface();
  const { colors } = useTheme();
  if (!error && !loading) return null;
  return (
    <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.amberWash, gap: 8 }}>
      {error && (
        <Text accessibilityRole="alert" style={labelStyle}>
          {ui.loadError}
        </Text>
      )}
      {loading && (
        <View style={controlRow}>
          <ActivityIndicator color={colors.primary} />
          <Label muted>{ui.loading}</Label>
        </View>
      )}
      {error && !loading && (
        <Action quiet onPress={retry}>
          {ui.retry}
        </Action>
      )}
    </View>
  );
}

export function InitialDataState({
  pending = false,
  state,
}: {
  pending?: boolean;
  /** Overrides the selected chapter's state, e.g. for a word screen showing another chapter. */
  state?: { loading: boolean; retry: () => void };
}) {
  const selected = useStudy();
  const { loading, retry } = state ?? selected;
  const { ui, labelStyle } = useInterface();
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        padding: 26,
        gap: 20,
        backgroundColor: colors.background,
      }}
    >
      {loading || pending ? (
        <>
          <ActivityIndicator size="large" color={colors.primary} />
          <Label style={{ textAlign: 'center' }}>{ui.loading}</Label>
        </>
      ) : (
        <>
          <Text accessibilityRole="alert" style={[labelStyle, { textAlign: 'center' }]}>
            {ui.loadError}
          </Text>
          <Label muted style={{ textAlign: 'center' }}>
            {ui.loadErrorHelp}
          </Label>
          <Action onPress={retry}>{ui.retry}</Action>
        </>
      )}
    </View>
  );
}

/** Opens a web page; without an app for it, the address is shown so it can be typed elsewhere. */
export function useOpenLink() {
  const { ui } = useInterface();
  return (url: string) => {
    Linking.openURL(url).catch(() => Alert.alert(ui.linkError, url));
  };
}

/** One source credit in Settings → About: a link of at least the minimum touch height. */
function CreditLink({
  url,
  style,
  children,
}: {
  url: string;
  style: TextStyle;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const openLink = useOpenLink();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openLink(url)}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={[style, { color: colors.muted }]}>
        {children}
        {lineEndSlack}
      </Text>
    </Pressable>
  );
}

const linkStyles = themed((colors) => {
  const name: TextStyle = {
    color: colors.primary,
    textDecorationLine: 'underline',
    ...latinInUrdu,
  };
  return { name };
});

/**
 * Settings → About: the required Quranic Arabic Corpus credit (morphology and grammar) and the
 * Quran.com credit for the ayah translations and Urdu word-by-word meanings; the privacy policy
 * and support pages both app stores require; and the app version.
 */
export function AboutSection() {
  const { ui, labelText, count } = useInterface();
  const name = [linkStyles(useTheme().colors).name, { fontSize: useScaledSize(14) }];
  const router = useRouter();
  const version = Constants.expoConfig?.version;
  return (
    <Section title={ui.about}>
      <CreditLink url="https://corpus.quran.com" style={labelText(14)}>
        {`${ui.grammarSource}: `}
        <InlineText style={name}>Quranic Arabic Corpus</InlineText>
      </CreditLink>
      <CreditLink url="https://quran.com" style={labelText(14)}>
        {`${ui.translationSource}: `}
        <InlineText style={name}>Quran.com</InlineText>
      </CreditLink>
      <Action quiet testID="open-privacy" onPress={() => router.navigate('/privacy')}>
        {ui.privacyPolicy}
      </Action>
      <Action quiet testID="open-support" onPress={() => router.navigate('/support')}>
        {ui.support}
      </Action>
      {version ? <Label muted>{`${ui.version} ${count(version)}`}</Label> : null}
    </Section>
  );
}
