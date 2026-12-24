import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  exampleQuranText,
  translationText,
  type GrammarTopicDetail,
  type ResolvedTopicExample,
} from '@quran-grammar/core';
import { AppIcon } from '@/components/app-icon';
import { BackBar } from '@/components/back-bar';
import { MarkedAyah } from '@/components/marked-ayah';
import { Action, Label, Paragraph, Section } from '@/components/study-ui';
import { largestWordSize, QuranWord, Text } from '@/components/text';
import { useTopic } from '@/state/content-hooks';
import { useInterface } from '@/state/preferences-provider';
import { useStackBack } from '@/state/use-back';
import { raisedEdge } from '@/theme/raised-edge';
import { cardStyle, lineEndSlack, radius, row, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/theme';
import { useTypography } from '@/theme/typography';
import { LoadState } from './practice-grammar';

const topicIdPattern = /^[a-z0-9-]{1,64}$/;
/** The room (dp) for an example's word beside its arrow on a phone 360dp wide (see wordRoom). */
const exampleWordRoom = 240;

export function validTopicId(value: unknown): string | null {
  return typeof value === 'string' && topicIdPattern.test(value) ? value : null;
}

export default function TopicScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = validTopicId(params.id);
  const { ui } = useInterface();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topic = useTopic(id);
  // The Back bar and the Android back button both run this (state/use-back.ts).
  const close = useStackBack();
  const container = {
    padding: 18,
    paddingBottom: Math.max(insets.bottom, 20),
    gap: 16,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  } as const;

  let body;
  if (!id || (!topic.loading && !topic.error && !topic.data))
    body = (
      <View style={container}>
        <Label>{ui.topicNotFound}</Label>
        <Action onPress={close}>{ui.backToStudy}</Action>
      </View>
    );
  else if (topic.loading || topic.error || !topic.data)
    body = (
      <View style={container}>
        <LoadState
          loading={topic.loading}
          error={Boolean(topic.error)}
          onRetry={topic.retry}
          onBack={close}
          backLabel={ui.back}
        />
      </View>
    );
  else
    body = (
      <ScrollView key={id} testID="topic-detail" contentContainerStyle={container}>
        <TopicBody
          topic={topic.data}
          onWord={(wordId) =>
            router.navigate({ pathname: '/word/[id]', params: { id: wordId, preview: '1' } })
          }
          onPractice={() =>
            router.navigate({
              pathname: '/practice/[topicId]',
              params: { topicId: topic.data!.id },
            })
          }
        />
        <Action quiet onPress={close}>
          {ui.back}
        </Action>
      </ScrollView>
    );

  return (
    <View style={{ flex: 1 }}>
      <BackBar onBack={close} title={ui.grammarTopics} />
      {body}
    </View>
  );
}

function TopicBody({
  topic,
  onWord,
  onPractice,
}: {
  topic: GrammarTopicDetail;
  onWord: (id: string) => void;
  onPractice: () => void;
}) {
  const { ui, count, isUrdu } = useInterface();
  const type = useTypography();
  const { colors } = useTheme();
  const card = cardStyle(colors);
  const paragraphs = topic.explanationUrdu
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const practice = (
    <Action onPress={onPractice} label={`${ui.practiceThisTopic}: ${topic.titleUrdu}`}>
      {`${ui.practiceThisTopic}${ui.separator}${count(topic.questionCount)} ${ui.topicQuestions}`}
    </Action>
  );
  return (
    <>
      <Stack.Screen options={{ title: ui.grammarTopics }} />
      <View style={{ ...card, gap: spacing.sm }}>
        <Text
          accessibilityRole="header"
          selectable
          style={[type.heading, type.urduText(28, 48), { color: colors.primary }]}
        >
          {topic.titleUrdu}
        </Text>
        <Text
          selectable
          style={{
            fontSize: 16,
            lineHeight: 24,
            textAlign: isUrdu ? 'right' : 'left',
            writingDirection: 'ltr',
            color: colors.muted,
          }}
        >
          {topic.titleEnglish}
        </Text>
        <Paragraph>{topic.summaryUrdu}</Paragraph>
        <Label muted>
          {`${count(topic.questionCount)} ${ui.topicQuestions}${ui.separator}${count(topic.occurrenceCount)} ${
            topic.occurrenceCount === 1 ? ui.topicOccurrence : ui.topicOccurrences
          }`}
        </Label>
      </View>
      {practice}
      {paragraphs.length > 0 && (
        <Section title={ui.explanation}>
          {paragraphs.map((paragraph, index) => (
            <Paragraph key={index}>{paragraph}</Paragraph>
          ))}
        </Section>
      )}
      {topic.pointsUrdu.length > 0 && (
        <Section title={ui.keyPoints}>
          {topic.pointsUrdu.map((point, index) => (
            <View key={index} style={{ ...row, alignItems: 'flex-start', gap: spacing.sm }}>
              <Text aria-hidden style={[type.body, { color: colors.gold }]}>
                •
              </Text>
              <Paragraph style={{ flex: 1 }}>{point}</Paragraph>
            </View>
          ))}
        </Section>
      )}
      {topic.examples.length > 0 && (
        <Section title={ui.annotatedExamples}>
          {topic.examples.map((example) => (
            <ExampleCard
              key={`${example.kind}-${example.wordId}`}
              example={example}
              onWord={onWord}
            />
          ))}
        </Section>
      )}
      {topic.quranicExamples.length > 0 && (
        <Section title={ui.moreQuranicExamples}>
          {topic.quranicExamples.map((example) => (
            <ExampleCard
              key={`${example.kind}-${example.wordId}`}
              example={example}
              onWord={onWord}
              compact
            />
          ))}
        </Section>
      )}
      {practice}
    </>
  );
}

function ExampleCard({
  example,
  onWord,
  compact = false,
}: {
  example: ResolvedTopicExample;
  onWord: (id: string) => void;
  compact?: boolean;
}) {
  const { ui, count, labelText, controlRow, isUrdu, translationId } = useInterface();
  const type = useTypography();
  const { colors } = useTheme();
  const translation = translationText(example.translations, translationId);
  const { arabicText } = type;
  const { word, ayah } = exampleQuranText(example, type.quranFont);
  const reference = `${count(example.surah)}:${count(example.ayah)}`;
  return (
    <Pressable
      testID={`topic-example-${example.wordId}`}
      accessibilityRole="button"
      // It stands for all the text in the card.
      accessibilityLabel={[
        `${word}، ${example.meaningUrdu}`,
        `${ui.surah} ${reference}`,
        ayah,
        translation,
        example.noteUrdu,
      ]
        .filter(Boolean)
        .join('. ')}
      accessibilityHint={ui.wordStudy}
      onPress={() => onWord(example.wordId)}
      style={({ pressed }) => ({
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        ...raisedEdge(pressed, 3),
        backgroundColor: pressed ? colors.wash : colors.background,
        padding: spacing.md,
        gap: spacing.xs,
      })}
    >
      {/* A wide word in large type goes below the reference, still at the end of its line. */}
      <View style={{ ...controlRow, flexWrap: 'wrap' }}>
        <View
          style={{
            paddingHorizontal: spacing.sm,
            paddingVertical: 2,
            borderRadius: radius.sm,
            backgroundColor: colors.wash,
          }}
        >
          <Text style={[labelText(14), { color: colors.primary }]}>{reference}
            {lineEndSlack}
          </Text>
        </View>
        <View
          style={{
            ...controlRow,
            gap: spacing.xs,
            [isUrdu ? 'marginRight' : 'marginLeft']: 'auto',
          }}
        >
          <QuranWord
            word={word}
            font={type.quranFont}
            style={[
              type.arabic,
              arabicText(30, largestWordSize(type.quranFont.family, exampleWordRoom)),
              { color: colors.primary },
            ]}
            room={exampleWordRoom}
          />
          <AppIcon name={isUrdu ? 'chevronLeft' : 'chevronRight'} size={18} />
        </View>
      </View>
      <MarkedAyah texts={example} wordId={example.wordId} style={arabicText(compact ? 23 : 26)} />
      {translation ? (
        <Paragraph muted translation>
          {translation}
        </Paragraph>
      ) : null}
      {example.noteUrdu ? (
        <View
          style={{
            borderRightWidth: 3,
            borderColor: colors.gold,
            paddingRight: spacing.sm,
          }}
        >
          <Paragraph>{example.noteUrdu}</Paragraph>
        </View>
      ) : null}
    </Pressable>
  );
}
