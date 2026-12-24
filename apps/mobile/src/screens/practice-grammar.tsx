import { memo, useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeText, searchTopics, type GrammarTopicSummary } from '@quran-grammar/core';
import { AppIcon } from '@/components/app-icon';
import { BackBar } from '@/components/back-bar';
import { RevealScrollView } from '@/components/reveal-scroll-view';
import { SearchField } from '@/components/search-field';
import { Action, Label, PageTitle } from '@/components/study-ui';
import { Text } from '@/components/text';
import { usePracticeQuestions, useTopics } from '@/state/content-hooks';
import { useInterface } from '@/state/preferences-provider';
import { useStackBack } from '@/state/use-back';
import { raisedEdge } from '@/theme/raised-edge';
import { cardStyle, lineEndSlack, spacing } from '@/theme/tokens';
import { themed, useTheme } from '@/theme/theme';
import { useTypography } from '@/theme/typography';
import { QuizRunner } from './quick-practice';

const pageSize = 25;

export type ActivePractice = { kind: 'fatihah' } | { kind: 'topic'; id: string };

/**
 * The whole "Practice Grammar" tab body. It is rendered inside the study screen's ScrollView,
 * so the topic list is a plain paginated column rather than a nested vertical FlatList.
 * A quiz opens as its own stack screen (PracticeScreen), so its Back button, the Android back
 * button/gesture and the iOS edge swipe all return to this list. Memoized: it stays mounted while
 * hidden, and the study screen renders again at every ayah the reader passes.
 */
export const PracticeGrammar = memo(function PracticeGrammar() {
  const router = useRouter();
  const topics = useTopics();
  const openTopic = useCallback(
    (id: string) => router.navigate({ pathname: '/topic/[id]', params: { id } }),
    [router],
  );
  const practiseTopic = useCallback(
    (topicId: string) => router.navigate({ pathname: '/practice/[topicId]', params: { topicId } }),
    [router],
  );
  const practiseFatihah = useCallback(() => router.navigate('/quick-practice'), [router]);

  return (
    <TopicIndex
      topics={topics}
      onPractice={practiseTopic}
      onFatihah={practiseFatihah}
      onOpenTopic={openTopic}
    />
  );
});

/**
 * A quiz screen (routes practice/[topicId] and quick-practice): the Back bar above the quiz. Back
 * returns to the screen that opened it (the topic list or the topic screen); `active` null = an
 * unknown topic id.
 */
export function PracticeScreen({ active }: { active: ActivePractice | null }) {
  const { ui } = useInterface();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topics = useTopics();
  const goBack = useStackBack();
  const container = {
    padding: 18,
    paddingBottom: Math.max(insets.bottom, 20),
    gap: 16,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  } as const;
  return (
    <View style={{ flex: 1 }}>
      <BackBar onBack={goBack} title={ui.practiceGrammar} />
      {active ? (
        <RevealScrollView
          testID="topic-practice"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={container}
        >
          <PracticeSession
            active={active}
            topic={
              active.kind === 'topic'
                ? topics.data?.find((topic) => topic.id === active.id)
                : undefined
            }
            onExit={goBack}
            exitLabel={ui.back}
            onWord={(id) =>
              router.navigate({ pathname: '/word/[id]', params: { id, preview: '1' } })
            }
          />
        </RevealScrollView>
      ) : (
        <View style={container}>
          <Label>{ui.topicNotFound}</Label>
          <Action onPress={goBack}>{ui.backToStudy}</Action>
        </View>
      )}
    </View>
  );
}

/** Loads one question set and hands it to the shared quiz runner. */
export function PracticeSession({
  active,
  topic,
  onExit,
  onWord,
  exitLabel,
}: {
  active: ActivePractice;
  topic?: GrammarTopicSummary;
  onExit: () => void;
  onWord?: (id: string) => void;
  exitLabel?: string;
}) {
  const { ui } = useInterface();
  const topicId = active.kind === 'topic' ? active.id : null;
  const filter = useMemo(
    () => (topicId ? { topicId } : { set: 'fatihah' as const }),
    [topicId],
  );
  const questions = usePracticeQuestions(filter);
  if (questions.loading || questions.error || !questions.data)
    return (
      <LoadState
        loading={questions.loading}
        error={Boolean(questions.error)}
        onRetry={questions.retry}
        onBack={onExit}
        backLabel={exitLabel ?? ui.back}
      />
    );
  return (
    <QuizRunner
      key={topicId ?? 'fatihah'}
      questions={questions.data}
      title={active.kind === 'fatihah' ? ui.quickPractice : (topic?.titleUrdu ?? ui.practiceGrammar)}
      subtitle={active.kind === 'fatihah' ? ui.practiceDescription : topic?.titleEnglish}
      onExit={onExit}
      exitLabel={exitLabel ?? ui.back}
      onWord={onWord}
    />
  );
}

export function LoadState({
  loading,
  error,
  onRetry,
  onBack,
  backLabel,
}: {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onBack?: () => void;
  backLabel?: string;
}) {
  const { ui, labelStyle } = useInterface();
  const { colors } = useTheme();
  const card = cardStyle(colors);
  return (
    <View style={{ ...card, gap: spacing.md, alignItems: 'stretch' }}>
      {loading || !error ? (
        <>
          <ActivityIndicator color={colors.primary} />
          <Label muted style={{ textAlign: 'center' }}>
            {ui.loading}
          </Label>
        </>
      ) : (
        <>
          <Text accessibilityRole="alert" style={[labelStyle, { textAlign: 'center' }]}>
            {ui.loadFailed}
          </Text>
          <Action onPress={onRetry}>{ui.retry}</Action>
        </>
      )}
      {onBack && backLabel && !loading ? (
        <Action quiet onPress={onBack}>
          {backLabel}
        </Action>
      ) : null}
    </View>
  );
}

function TopicIndex({
  topics,
  onPractice,
  onFatihah,
  onOpenTopic,
}: {
  topics: ReturnType<typeof useTopics>;
  onPractice: (id: string) => void;
  onFatihah: () => void;
  onOpenTopic: (id: string) => void;
}) {
  const { ui, count, labelText, controlRow, isUrdu } = useInterface();
  const { colors } = useTheme();
  const card = cardStyle(colors);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  // Urdu, Arabic, Roman Urdu ("muraqab e izafi") or English, best matches first.
  const filtered = useMemo(() => {
    const list = topics.data ?? [];
    return normalizeText(query) ? searchTopics(list, query) : list;
  }, [topics.data, query]);
  const visible = filtered.slice(0, limit);
  const total = topics.data?.length;

  return (
    <View style={{ gap: spacing.lg }} testID="practice-grammar">
      <View style={{ gap: spacing.xs }}>
        <PageTitle>{ui.practiceGrammar}</PageTitle>
        <Label muted>{ui.practiceGrammarDescription}</Label>
      </View>

      <Pressable
        testID="practice-fatihah"
        accessibilityRole="button"
        accessibilityLabel={`${ui.quickPractice}. ${ui.practiceDescription}`}
        onPress={onFatihah}
        style={({ pressed }) => ({
          ...card,
          backgroundColor: pressed ? colors.lime : colors.wash,
          borderColor: colors.edge,
          ...raisedEdge(pressed, 4),
        })}
      >
        <View style={{ ...controlRow, gap: spacing.sm }}>
          <AppIcon name="spark" color={colors.gold} />
          <View style={{ flex: 1 }}>
            <Label style={{ fontWeight: '700', fontSize: 18 }}>
              {ui.quickPractice}
              {lineEndSlack}
            </Label>
            <Label muted>{ui.practiceDescription}</Label>
          </View>
          <AppIcon name={isUrdu ? 'chevronLeft' : 'chevronRight'} />
        </View>
      </Pressable>

      <View style={{ gap: spacing.sm }}>
        <Text accessibilityRole="header" style={[labelText(18), { fontWeight: '600' }]}>
          {ui.allTopics}
          {total === undefined
            ? ''
            : filtered.length < total
              ? `${ui.separator}${count(filtered.length)} / ${count(total)}`
              : `${ui.separator}${count(total)}`}
        </Text>
        <SearchField
          testID="topic-search"
          label={ui.searchTopics}
          placeholder={ui.searchTopicsHint}
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            setLimit(pageSize);
          }}
        />
      </View>

      {topics.loading || topics.error || !topics.data ? (
        <LoadState
          loading={topics.loading}
          error={Boolean(topics.error)}
          onRetry={topics.retry}
        />
      ) : filtered.length === 0 ? (
        <Label muted>{ui.noTopics}</Label>
      ) : (
        <View style={{ gap: spacing.md }}>
          {visible.map((topic) => (
            <TopicRow
              key={topic.id}
              topic={topic}
              onPractice={onPractice}
              onOpenTopic={onOpenTopic}
            />
          ))}
          {filtered.length > visible.length ? (
            <Action quiet onPress={() => setLimit(limit + pageSize)}>
              {`${ui.showMore}${ui.separator}${count(visible.length)} / ${count(filtered.length)}`}
            </Action>
          ) : null}
        </View>
      )}
    </View>
  );
}

function TopicRow({
  topic,
  onPractice,
  onOpenTopic,
}: {
  topic: GrammarTopicSummary;
  onPractice: (id: string) => void;
  onOpenTopic: (id: string) => void;
}) {
  const { ui, count, labelText, controlRow, isUrdu } = useInterface();
  const type = useTypography();
  const { colors } = useTheme();
  const card = cardStyle(colors);
  const styles = practiceStyles(colors);
  // The card starts a quiz, and the first of the two buttons below says so.
  const practice = `${ui.practice}${ui.separator}${count(topic.questionCount)} ${ui.topicQuestions}`;
  const footerButton = ({ pressed }: { pressed: boolean }): ViewStyle => ({
    ...controlRow,
    gap: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    opacity: pressed ? 0.6 : 1,
  });
  return (
    <View
      style={{ ...card, padding: 0, gap: 0, overflow: 'hidden' }}
      testID={`topic-row-${topic.id}`}
    >
      <Pressable
        testID={`practice-topic-${topic.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${topic.titleUrdu}، ${topic.titleEnglish}. ${practice}`}
        onPress={() => onPractice(topic.id)}
        style={({ pressed }) => ({
          padding: spacing.lg,
          gap: spacing.xs,
          minHeight: 64,
          backgroundColor: pressed ? colors.wash : colors.paper,
        })}
      >
        <Text style={[type.heading, type.urduText(20, 34), { color: colors.primary }]}>
          {topic.titleUrdu}
        </Text>
        <Text style={[styles.english, isUrdu && styles.englishInUrdu]}>{topic.titleEnglish}</Text>
        <Text style={type.small}>{topic.summaryUrdu}</Text>
      </Pressable>
      <View
        style={{
          ...controlRow,
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          borderTopWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: spacing.sm,
        }}
      >
        {/* Screen readers have this button already: the card above, with the topic's name. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          onPress={() => onPractice(topic.id)}
          style={footerButton}
        >
          <AppIcon name="spark" color={colors.gold} size={18} />
          <Text style={[labelText(15), { color: colors.primary }]}>
            {practice}
            {lineEndSlack}
          </Text>
        </Pressable>
        <Pressable
          testID={`open-topic-${topic.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${ui.openTopic}: ${topic.titleUrdu}`}
          onPress={() => onOpenTopic(topic.id)}
          style={footerButton}
        >
          <Text style={[labelText(15), { color: colors.primary }]}>{ui.openTopic}
            {lineEndSlack}
          </Text>
          <AppIcon name={isUrdu ? 'chevronLeft' : 'chevronRight'} size={18} />
        </Pressable>
      </View>
    </View>
  );
}

const practiceStyles = themed(
  (colors) =>
    ({
      english: {
        fontSize: 14,
        lineHeight: 20,
        color: colors.muted,
        textAlign: 'left',
        writingDirection: 'ltr',
      },
      englishInUrdu: { textAlign: 'right' },
    }) as const,
);
