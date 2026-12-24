import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  getPracticeProgress,
  getSurahTitle,
  gradePracticeAnswer,
  practiceOptionText,
  shownOptions,
  type PracticeQuestion,
} from '@quran-grammar/core';
import { AppIcon } from '@/components/app-icon';
import { MarkedAyah } from '@/components/marked-ayah';
import { RootLetters } from '@/components/root-letters';
import { useReveal } from '@/components/reveal-scroll-view';
import { Action, Label, Paragraph } from '@/components/study-ui';
import { Text } from '@/components/text';
import { useInterface } from '@/state/preferences-provider';
import { useAnnouncement } from '@/state/use-announcement';
import { parseWordLocation } from '@/state/word-location';
import { raisedEdge } from '@/theme/raised-edge';
import { cardStyle, lineEndSlack, radius, spacing } from '@/theme/tokens';
import { themed, useTheme } from '@/theme/theme';
import { useTypography } from '@/theme/typography';

const resultIconSize = 22;

/**
 * Reusable multiple-choice runner: one question at a time, choose → check → feedback with the
 * Urdu explanation → next, then a score screen. Answers live only in component state.
 */
export function QuizRunner({
  questions,
  title,
  subtitle,
  onExit,
  exitLabel,
  onWord,
}: {
  questions: readonly PracticeQuestion[];
  /** Urdu topic title (or interface title for the Al-Fatihah set). */
  title: string;
  subtitle?: string;
  onExit: () => void;
  exitLabel: string;
  onWord?: (id: string) => void;
}) {
  const { ui, count, language, labelStyle, labelText, controlRow } = useInterface();
  const { colors } = useTheme();
  const styles = quizStyles(colors);
  const type = useTypography();
  const [round, setRound] = useState(Math.random);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const total = questions.length;
  const progress = getPracticeProgress(questions, answers);
  const complete = index >= total;
  const question = complete ? undefined : questions[index];
  const checked = question ? Object.hasOwn(answers, question.id) : false;
  const correct = question && checked ? gradePracticeAnswer(question, answers[question.id]) : null;
  const wordId = question?.wordId;
  const place = parseWordLocation(wordId);
  const score = `${ui.practiceScore}: ${count(progress.correct)} / ${count(total)}`;
  const result = correct === null ? null : correct ? ui.correctAnswer : ui.tryAgainAnswer;
  useAnnouncement(
    question && result
      ? `${result} ${question.explanationUrdu}`
      : complete && total > 0
        ? `${ui.practiceComplete}. ${score}`
        : null,
  );
  // The step that follows is often below the screen: the button after choosing, the explanation
  // after checking. A new question starts at the top.
  const { show, toTop } = useReveal();
  const checkButton = useRef<View>(null);
  const feedback = useRef<View>(null);
  const justChecked = useRef(false);
  const restart = () => {
    toTop();
    setRound(Math.random());
    setIndex(0);
    setAnswers({});
    setSelected(null);
  };
  const titleStyle = /[؀-ۿ]/.test(title) ? type.heading : [labelText(19), styles.titleLtr];

  return (
    <View style={styles.shell} testID="quiz-runner">
      <View style={{ ...controlRow, gap: spacing.sm }}>
        <AppIcon name="spark" color={colors.gold} />
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={titleStyle}>
            {title}
          </Text>
          {subtitle ? (
            /[؀-ۿ]/.test(subtitle) ? (
              <Label muted>{subtitle}</Label>
            ) : (
              // A topic's English title in the Urdu interface: the Urdu font has no Latin, and the
              // fallback for it was a serif (Times on iOS). Latin is set in the system font.
              <Text style={[styles.latinSubtitle, { textAlign: labelStyle.textAlign }]}>
                {subtitle}
              </Text>
            )
          ) : null}
        </View>
      </View>

      {total === 0 ? (
        <>
          <Label muted>{ui.topicNotFound}</Label>
          <Action quiet onTint onPress={onExit}>
            {exitLabel}
          </Action>
        </>
      ) : complete || !question ? (
        <View accessibilityLiveRegion="polite" style={{ gap: spacing.md }} testID="quiz-score">
          <Label style={{ fontSize: 22, fontWeight: '700' }}>{ui.practiceComplete}</Label>
          <Label>{score}</Label>
          <Action onPress={restart}>{ui.restartPractice}</Action>
          <Action quiet onTint onPress={onExit}>
            {exitLabel}
          </Action>
        </View>
      ) : (
        <>
          <View style={{ gap: spacing.xs }}>
            <Label muted>
              {ui.question} {count(index + 1)} {ui.of} {count(total)}
            </Label>
            <View
              style={{ ...controlRow, gap: 3 }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {questions.map((item, itemIndex) => (
                <View
                  key={item.id}
                  style={{
                    flex: 1,
                    height: 5,
                    borderRadius: radius.pill,
                    backgroundColor:
                      itemIndex < index || (itemIndex === index && checked)
                        ? colors.primary
                        : colors.edge,
                  }}
                />
              ))}
            </View>
          </View>
          <Text selectable style={[type.heading, type.urduText(23)]}>
            {question.promptUrdu}
          </Text>
          {question.ayah && wordId && place ? (
            <View style={styles.ayah} testID="question-ayah">
              <MarkedAyah texts={question.ayah} wordId={wordId} style={type.arabicText(26)} />
              <Label muted>
                {`${getSurahTitle(place.surah, language)}${ui.separator}${ui.ayah} ${count(place.ayah)}`}
              </Label>
            </View>
          ) : null}
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={ui.chooseAnswer}
            style={{ gap: spacing.sm }}
          >
            {shownOptions(question, round).map((option) => {
              // Quranic word options in the selected Quran font's orthography (IndoPak fonts).
              const text = practiceOptionText(option, type.quranFont);
              const quranic = option.language === 'ar';
              const chosen = selected === option.id;
              const rightAnswer = checked && option.id === question.correctOptionId;
              const wrongChoice = checked && chosen && !rightAnswer;
              return (
                <Pressable
                  key={option.id}
                  testID={`answer-${option.id}`}
                  accessibilityRole="radio"
                  accessibilityLabel={
                    rightAnswer
                      ? `${text}، ${ui.correctOption}`
                      : wrongChoice
                        ? `${text}، ${ui.incorrectOption}`
                        : text
                  }
                  accessibilityState={{ checked: chosen, disabled: checked }}
                  disabled={checked}
                  onPress={() => {
                    setSelected(option.id);
                    show(checkButton.current);
                  }}
                  style={({ pressed }) => ({
                    borderRadius: radius.md,
                    borderWidth: 2,
                    ...raisedEdge(pressed, 4, { minHeight: 60, rest: 2 }),
                    // Room for the result icon, so a long option never runs under it.
                    paddingHorizontal: resultIconSize + spacing.lg,
                    paddingVertical: spacing.sm,
                    justifyContent: 'center',
                    backgroundColor: rightAnswer
                      ? colors.lime
                      : wrongChoice
                        ? colors.amberWash
                        : chosen
                          ? colors.paper
                          : colors.background,
                    borderColor: rightAnswer
                      ? colors.primary
                      : wrongChoice
                        ? colors.amber
                        : chosen
                          ? colors.primary
                          : colors.border,
                  })}
                >
                  {quranic && !/\p{M}/u.test(text) ? (
                    <RootLetters size={29} style={styles.option}>
                      {text}
                    </RootLetters>
                  ) : (
                    <Text style={[quranic ? type.arabic : type.body, styles.option]}>
                      {text}
                      {lineEndSlack}
                    </Text>
                  )}
                  {rightAnswer || wrongChoice ? (
                    <View style={{ position: 'absolute', left: spacing.sm }}>
                      <AppIcon
                        name={rightAnswer ? 'check' : 'close'}
                        color={rightAnswer ? colors.primary : colors.amber}
                        size={resultIconSize}
                      />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          {/* Views of their own for each question: one that is used again reports no layout if it has
              the same place and height as last time. */}
          {checked ? (
            <View
              key={`feedback-${question.id}`}
              ref={feedback}
              onLayout={() => {
                if (justChecked.current) show(feedback.current);
                justChecked.current = false;
              }}
              accessibilityLiveRegion="polite"
              style={{ gap: spacing.md }}
            >
              <Text
                accessibilityRole="header"
                style={[
                  labelStyle,
                  { fontWeight: '700', color: correct ? colors.primary : colors.amber },
                ]}
              >
                {result}
              </Text>
              <Paragraph>{question.explanationUrdu}</Paragraph>
              <Action
                onPress={() => {
                  toTop();
                  setIndex(index + 1);
                  setSelected(null);
                }}
              >
                {index === total - 1 ? ui.seeResult : ui.nextQuestion}
              </Action>
              {onWord && wordId && place ? (
                <Action quiet onTint onPress={() => onWord(wordId)}>
                  {ui.wordStudy}
                </Action>
              ) : null}
            </View>
          ) : (
            <View key={`check-${question.id}`} ref={checkButton}>
              <Action
                disabled={!selected}
                onPress={() => {
                  if (!selected || gradePracticeAnswer(question, selected) === null) return;
                  justChecked.current = true;
                  setAnswers({ ...answers, [question.id]: selected });
                }}
              >
                {ui.checkAnswer}
              </Action>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const quizStyles = themed(
  (colors) =>
    ({
      shell: {
        ...cardStyle(colors),
        backgroundColor: colors.wash,
        borderColor: colors.edge,
        borderBottomWidth: 4,
        gap: spacing.lg,
      },
      titleLtr: { fontWeight: '700' },
      option: { textAlign: 'center', color: colors.ink },
      // The ayah that a question is about; without the edge of an answer.
      ayah: {
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: radius.md,
        backgroundColor: colors.paper,
        gap: 2,
      },
      latinSubtitle: { fontSize: 14, lineHeight: 20, color: colors.muted, writingDirection: 'ltr' },
    }) as const,
);
