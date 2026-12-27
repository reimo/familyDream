import { Text, View } from 'react-native';
import { ACHIEVEMENTS, LEVELS, type AchievementDef, type LevelDef } from '@familydream/content';
import { Card, EmptyState, Pill, Row, T, colors, inCurrency, radius, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { LevelBadge } from '@/features/game/components';
import { useViewing } from '@/features/game/hooks';
import { Grid, Page, QueryGate, SectionTitle } from '@/features/shared/layout';
import { safe } from '@/features/shared/util';

export default function TrophiesScreen() {
  const { userId } = useViewing();
  const progress = useApiQuery('learnProgress', userId ? { query: { userId } } : {});

  return (
    <QueryGate loading={progress.isLoading} error={progress.error} onRetry={() => progress.refetch()}>
      {() => {
        const p = progress.data!;
        const unlocked = new Map(p.achievements.filter((a) => a.unlockedAt).map((a) => [a.id, a.unlockedAt!]));
        const defs = safe(() => ACHIEVEMENTS, [] as AchievementDef[]);
        // include any unlocked ids not (yet) in the content package
        const all: AchievementDef[] = [...defs, ...[...unlocked.keys()].filter((id) => !defs.some((d) => d.id === id)).map((id) => ({ id, title: id.replace(/-/g, ' '), emoji: '🏅', description: '', xp: 0 }))];
        const sorted = [...all].sort((a, b) => Number(unlocked.has(b.id)) - Number(unlocked.has(a.id)));
        const levels = safe(() => LEVELS, [] as LevelDef[]);
        return (
          <Page onRefresh={() => progress.refetch()} refreshing={progress.isRefetching}>
            <Card tint={colors.play.tint} style={{ gap: space.md }}>
              <Row style={{ justifyContent: 'space-between' }} wrap>
                <T variant="title">🏆 {unlocked.size} of {all.length} trophies</T>
              </Row>
              <LevelBadge xp={p.xp} />
            </Card>

            {levels.length ? (
              <View style={{ gap: space.sm }}>
                <SectionTitle emoji="🪜">Levels</SectionTitle>
                <Row wrap gap={space.sm}>
                  {levels.map((l) => {
                    const reached = p.xp.xp >= l.minXp;
                    const current = l.level === p.xp.level;
                    return (
                      <View key={l.level} accessible accessibilityLabel={`Level ${l.level} ${l.name}, ${reached ? 'reached' : `needs ${l.minXp} XP`}`}>
                        <Pill text={`${reached ? '⭐' : '🔒'} ${l.level}. ${l.name}${reached ? '' : ` · ${l.minXp} XP`}`} color={current ? '#fff' : reached ? colors.purple : colors.muted} bg={current ? colors.purple : undefined} />
                      </View>
                    );
                  })}
                </Row>
              </View>
            ) : null}

            <SectionTitle emoji="🎖️">Achievements</SectionTitle>
            {all.length === 0 ? (
              <Card><EmptyState emoji="🏅" title="Trophies coming soon" body="Keep playing — trophies will appear here." /></Card>
            ) : (
              <Grid cols={4} phoneCols={2}>
                {sorted.map((a) => <TrophyTile key={a.id} def={a} unlockedAt={unlocked.get(a.id) ?? null} />)}
              </Grid>
            )}
          </Page>
        );
      }}
    </QueryGate>
  );
}

function TrophyTile({ def, unlockedAt }: { def: AchievementDef; unlockedAt: string | null }) {
  const on = !!unlockedAt;
  const date = on ? new Date(unlockedAt!).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
  return (
    <Card
      style={{ alignItems: 'center', gap: space.xs, minHeight: 170, backgroundColor: on ? colors.surface : colors.surfaceAlt, borderWidth: on ? 2 : 0, borderColor: `${colors.orange}66` }}
    >
      <View accessible accessibilityLabel={`${def.title}, ${on ? `unlocked ${date}` : 'locked'}. ${inCurrency(def.description)}`} style={{ alignItems: 'center', gap: space.xs }}>
        <View style={{ width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? `${colors.orange}22` : colors.line }}>
          <Text style={{ fontSize: 32, opacity: on ? 1 : 0.35 }}>{on ? def.emoji : '🔒'}</Text>
        </View>
        <T variant="label" color={on ? colors.ink : colors.muted} style={{ textAlign: 'center', textTransform: 'capitalize' }}>{def.title}</T>
        {def.description ? <T variant="caption" style={{ textAlign: 'center' }}>{inCurrency(def.description)}</T> : null}
        {on ? <Pill text={`✓ ${date}`} color={colors.green} /> : def.xp ? <Pill text={`+${def.xp} XP`} color={colors.muted} /> : null}
      </View>
    </Card>
  );
}
