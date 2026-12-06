import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { lessonsForBand, type Lesson, type LessonTopic } from '@familydream/content';
import { TOPICS } from '@/features/learn/topics';
import type { LessonProgress } from '@familydream/schemas';
import { Card, EmptyState, Pill, ProgressBar, Row, T, colors, radius, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FeatureLocked, LevelBadge } from '@/features/game/components';
import { Grid, Page, QueryGate, SectionTitle } from '@/features/shared/layout';
import { safe, say } from '@/features/shared/util';

export default function LearnScreen() {
  const { user, isParent, settings } = useAuth();
  const band = isParent ? 'adult' : user?.ageBand ?? '10-13';
  const progress = useApiQuery('learnProgress');
  const enabled = isParent || !settings || settings.visibleFeatures.includes('learn');

  if (!enabled) return <FeatureLocked feature="Learning" />;

  return (
    <QueryGate loading={progress.isLoading} error={progress.error} onRetry={() => progress.refetch()}>
      {() => {
        const p = progress.data!;
        const lessons = safe(() => lessonsForBand(band), [] as Lesson[]);
        const done = new Map<string, LessonProgress>(p.lessons.map((l) => [l.lessonId, l]));
        const groups = (Object.keys(TOPICS) as LessonTopic[])
          .map((t) => ({ topic: t, lessons: lessons.filter((l) => l.topic === t) }))
          .filter((g) => g.lessons.length);
        const finished = lessons.filter((l) => done.has(l.id)).length;
        return (
          <Page onRefresh={() => progress.refetch()} refreshing={progress.isRefetching}>
            <Card tint={colors.play.tint} style={{ gap: space.md }}>
              <T variant="title">{say(band, { young: 'Learn & earn XP! 🧠', mid: 'Level up your money brain 🧠', teen: 'Money skills, 3 minutes at a time', adult: 'All lessons (every age band)' })}</T>
              <LevelBadge xp={p.xp} />
              {lessons.length ? (
                <View style={{ gap: 4 }}>
                  <ProgressBar value={finished / lessons.length} color={colors.green} />
                  <T variant="caption">{finished} of {lessons.length} lessons done</T>
                </View>
              ) : null}
            </Card>
            {groups.length === 0 ? (
              <Card><EmptyState emoji="📚" title="Lessons are on their way" body="Check back soon for new lessons." /></Card>
            ) : (
              groups.map((g) => (
                <View key={g.topic} style={{ gap: space.md }}>
                  <SectionTitle emoji={TOPICS[g.topic].emoji}>{TOPICS[g.topic].label}</SectionTitle>
                  <Grid cols={3} phoneCols={1}>
                    {g.lessons.map((l) => <LessonTile key={l.id} lesson={l} progress={done.get(l.id)} />)}
                  </Grid>
                </View>
              ))
            )}
          </Page>
        );
      }}
    </QueryGate>
  );
}

function LessonTile({ lesson, progress }: { lesson: Lesson; progress?: LessonProgress }) {
  const t = TOPICS[lesson.topic];
  return (
    <Pressable
      onPress={() => router.push(`/learn/${lesson.id}` as Href)}
      accessibilityRole="link"
      accessibilityLabel={`${lesson.title}${progress ? ', completed' : ''}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: `${t.color}22`, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 26 }}>{lesson.emoji}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="label" color={colors.ink}>{lesson.title}</T>
          <Row gap={space.xs} wrap>
            <Pill text={`⏱ ${lesson.minutes} min`} color={colors.inkSoft} />
            <Pill text={`+${lesson.xp} XP`} color={colors.purple} />
            {progress ? <Pill text={`${Math.round(progress.quizScore * 100)}% quiz`} color={colors.green} /> : null}
          </Row>
        </View>
        <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: progress ? colors.green : colors.surfaceAlt }}>
          <Text style={{ color: progress ? '#fff' : colors.muted, fontWeight: '800' }}>{progress ? '✓' : '›'}</Text>
        </View>
      </Card>
    </Pressable>
  );
}
