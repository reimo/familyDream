import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { Lesson } from '@familydream/content';
import type { AgeBand } from '@familydream/schemas';
import { Button, Card, ProgressBar, Row, T, colors, font, inCurrency, radius, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { LessonVisualView } from '../explainers';
import { AchievementCelebration } from '../game/components';
import { errorMessage, useCelebrateAchievements } from '../game/hooks';
import { Page, useWide } from '../shared/layout';
import { TOPICS } from './topics';

type Phase = { kind: 'cards'; i: number } | { kind: 'quiz'; i: number; picked: number | null } | { kind: 'done' };

const FEATURE_ROUTE: Record<NonNullable<Lesson['relatedFeature']>, { path: string; label: string }> = {
  save: { path: '/play/save', label: 'Try it in Save 🐷' },
  borrow: { path: '/play/borrow', label: 'Visit the Family Bank 🏦' },
  invest: { path: '/play/invest', label: 'Try investing 🌱' },
  budget: { path: '/play/budget', label: 'Make a budget 📋' },
  chores: { path: '/chores', label: 'See my chores 🧹' },
  give: { path: '/play/give', label: 'Give some money 💝' },
};

export function LessonPlayer({ lesson, band, alreadyDone }: { lesson: Lesson; band: AgeBand; alreadyDone: boolean }) {
  const [phase, setPhase] = useState<Phase>(lesson.cards.length ? { kind: 'cards', i: 0 } : { kind: 'quiz', i: 0, picked: null });
  const [correct, setCorrect] = useState(0);
  const complete = useApiMutation('completeLesson');
  // shown right here (and marked seen), so they aren't celebrated again on the play home
  const celebrate = useCelebrateAchievements(complete.data?.newAchievements);
  const { wide } = useWide();
  const topic = TOPICS[lesson.topic];
  const steps = lesson.cards.length + lesson.quiz.length;
  const stepNo = phase.kind === 'cards' ? phase.i : phase.kind === 'quiz' ? lesson.cards.length + phase.i : steps;

  const finish = (score: number) => {
    setPhase({ kind: 'done' });
    complete.mutate({ params: { id: lesson.id }, body: { quizScore: score } });
  };

  const header = (
    <View style={{ gap: space.sm }}>
      <Row gap={space.sm}>
        <Text style={{ fontSize: 28 }}>{lesson.emoji}</Text>
        <T variant="title" style={{ flex: 1 }}>{lesson.title}</T>
      </Row>
      <ProgressBar value={steps ? stepNo / steps : 1} color={topic.color} height={8} />
    </View>
  );

  if (phase.kind === 'cards') {
    const card = lesson.cards[phase.i]!;
    const last = phase.i === lesson.cards.length - 1;
    return (
      <Page>
        {header}
        <Card style={{ gap: space.lg }}>
          <T variant="caption">CARD {phase.i + 1} OF {lesson.cards.length}</T>
          <View style={{ flexDirection: wide && card.visual ? 'row' : 'column', gap: space.xl }}>
            <View style={{ flex: 1, gap: space.md }}>
              <T variant="heading" style={{ fontSize: band === '6-9' ? 24 : font.size.lg }}>{inCurrency(card.title)}</T>
              <T style={{ fontSize: band === '6-9' ? 19 : 17, lineHeight: band === '6-9' ? 28 : 25, color: colors.ink }}>{inCurrency(card.body)}</T>
            </View>
            {card.visual ? <View style={{ flex: wide ? 1.3 : undefined }}><LessonVisualView visual={card.visual} band={band} /></View> : null}
          </View>
        </Card>
        <Dots count={lesson.cards.length} active={phase.i} color={topic.color} onPick={(i) => setPhase({ kind: 'cards', i })} />
        <Row gap={space.md}>
          <Button mood="play" kind="secondary" title="Back" onPress={() => setPhase({ kind: 'cards', i: phase.i - 1 })} disabled={phase.i === 0} style={{ flex: 1 }} />
          <Button
            mood="play"
            title={last ? (lesson.quiz.length ? 'Start quiz 🎯' : 'Finish 🎉') : 'Next'}
            onPress={() => (last ? (lesson.quiz.length ? setPhase({ kind: 'quiz', i: 0, picked: null }) : finish(1)) : setPhase({ kind: 'cards', i: phase.i + 1 }))}
            style={{ flex: 2 }}
          />
        </Row>
      </Page>
    );
  }

  if (phase.kind === 'quiz') {
    const qq = lesson.quiz[phase.i]!;
    const answered = phase.picked != null;
    const right = answered && phase.picked === qq.answerIndex;
    const last = phase.i === lesson.quiz.length - 1;
    return (
      <Page>
        {header}
        <Card style={{ gap: space.lg, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
          <T variant="caption">QUESTION {phase.i + 1} OF {lesson.quiz.length}</T>
          <T variant="heading" style={{ fontSize: band === '6-9' ? 22 : font.size.lg }}>{inCurrency(qq.question)}</T>
          <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
            {qq.choices.map(inCurrency).map((c, i) => {
              const isAnswer = i === qq.answerIndex;
              const isPicked = i === phase.picked;
              const border = !answered ? colors.line : isAnswer ? colors.green : isPicked ? colors.red : colors.line;
              const bg = !answered ? colors.surface : isAnswer ? `${colors.green}18` : isPicked ? `${colors.red}14` : colors.surface;
              return (
                <Pressable
                  key={i}
                  disabled={answered}
                  onPress={() => { setPhase({ ...phase, picked: i }); if (isAnswer) setCorrect((n) => n + 1); }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isPicked, disabled: answered }}
                  accessibilityLabel={c}
                  style={({ pressed }) => ({ minHeight: 54, padding: space.md, borderRadius: radius.md, borderWidth: 2, borderColor: border, backgroundColor: bg, justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
                >
                  <Row gap={space.sm}>
                    <Text style={{ fontSize: 18 }}>{answered ? (isAnswer ? '✅' : isPicked ? '❌' : '⚪️') : String.fromCharCode(65 + i)}</Text>
                    <T style={{ flex: 1, color: colors.ink }}>{c}</T>
                  </Row>
                </Pressable>
              );
            })}
          </View>
          {answered ? (
            <View style={{ gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: right ? `${colors.green}14` : `${colors.orange}14` }} accessibilityLiveRegion="polite">
              <T variant="label" color={right ? colors.green : colors.orange}>{right ? '🎉 Correct!' : '🤔 Not quite'}</T>
              <T>{inCurrency(qq.explanation)}</T>
            </View>
          ) : null}
          <Button
            mood="play"
            title={last ? 'See my results' : 'Next question'}
            disabled={!answered}
            onPress={() => (last ? finish(correct / lesson.quiz.length) : setPhase({ kind: 'quiz', i: phase.i + 1, picked: null }))}
          />
        </Card>
      </Page>
    );
  }

  const total = lesson.quiz.length || 1;
  const score = lesson.quiz.length ? correct / total : 1;
  const related = lesson.relatedFeature ? FEATURE_ROUTE[lesson.relatedFeature] : null;
  return (
    <Page>
      <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <Text style={{ fontSize: 64 }}>{score === 1 ? '🏆' : score >= 0.6 ? '🌟' : '💪'}</Text>
        <T variant="title" style={{ textAlign: 'center' }}>{score === 1 ? 'Perfect score!' : score >= 0.6 ? 'Great job!' : 'Lesson complete!'}</T>
        {lesson.quiz.length ? <T>You got {correct} of {lesson.quiz.length} right.</T> : null}
        {complete.isPending ? <T variant="caption">Saving your progress…</T> : null}
        {complete.error ? (
          <View style={{ alignItems: 'center', gap: space.sm }}>
            <T color={colors.negative}>{errorMessage(complete.error)}</T>
            <Button mood="play" kind="secondary" title="Try saving again" onPress={() => complete.mutate({ params: { id: lesson.id }, body: { quizScore: score } })} />
          </View>
        ) : null}
        {complete.data ? (
          <View style={{ width: '100%', gap: space.md, alignItems: 'center' }}>
            <View style={{ backgroundColor: colors.purple, borderRadius: radius.pill, paddingHorizontal: space.xl, paddingVertical: space.sm }}>
              <Text style={{ color: '#fff', fontSize: font.size.xl, fontWeight: font.weight.heavy }}>+{complete.data.xpGained} XP</Text>
            </View>
            {alreadyDone && complete.data.xpGained === 0 ? <T variant="caption">You already finished this one — practice makes perfect!</T> : null}
            <T variant="caption">Level {complete.data.xp.level} · {complete.data.xp.levelName}</T>
            <View style={{ width: '100%' }}><AchievementCelebration ids={celebrate.ids} onDismiss={celebrate.dismiss} /></View>
          </View>
        ) : null}
        <Row wrap gap={space.md} style={{ justifyContent: 'center' }}>
          <Button mood="play" title="More lessons" onPress={() => (router.canGoBack() ? router.back() : router.replace('/learn' as Href))} />
          {related ? <Button mood="play" kind="secondary" title={related.label} onPress={() => router.push(related.path as Href)} /> : null}
          <Button mood="play" kind="ghost" title="Do it again" onPress={() => { setCorrect(0); complete.reset(); celebrate.dismiss(); setPhase(lesson.cards.length ? { kind: 'cards', i: 0 } : { kind: 'quiz', i: 0, picked: null }); }} />
        </Row>
      </Card>
    </Page>
  );
}

function Dots({ count, active, color, onPick }: { count: number; active: number; color: string; onPick: (i: number) => void }) {
  if (count < 2) return null;
  return (
    <Row gap={space.xs} style={{ justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, i) => (
        <Pressable key={i} onPress={() => onPick(i)} accessibilityRole="button" accessibilityLabel={`Card ${i + 1}`} hitSlop={8}>
          <View style={{ width: i === active ? 22 : 10, height: 10, borderRadius: 5, backgroundColor: i === active ? color : colors.line }} />
        </Pressable>
      ))}
    </Row>
  );
}
