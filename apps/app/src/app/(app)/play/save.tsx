import { View } from 'react-native';
import { overCapApr } from '@familydream/schemas';
import { Button, Card, LineChart, Row, Stat, T, colors, space, scaled, toUnits } from '@familydream/ui';
import { CompoundVsSimple, ExplainerBoundary } from '@/features/explainers';
import { FeatureLocked } from '@/features/game/components';
import { KidGoals } from '@/features/game/Goals';
import { featureOn, useBand, useGame, useGo, useViewing, walletOf } from '@/features/game/hooks';
import { ChartFallback, Columns, Grid, Page, QueryGate, SectionTitle, Takeaway } from '@/features/shared/layout';
import { nextInterest, periodName, savingsAfter } from '@/components/real/savings';
import { useAuth } from '@/lib/auth';
import { fmt, pct, say } from '@/features/shared/util';

export default function SaveScreen() {
  const { userId, readOnly } = useViewing();
  const q = useGame(userId);
  const go = useGo(userId);
  const band = useBand(q.data?.member);
  const period = periodName(useAuth().family?.gameClockMode);

  return (
    <QueryGate loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}>
      {() => {
        const o = q.data!;
        if (!featureOn(o.member, 'save')) return <FeatureLocked feature="Saving" />;
        const save = walletOf(o, 'SAVE');
        const apr = o.savingsApr;
        const cap = o.savingsCapCents;
        const growth = nextInterest(save, apr, cap);
        const hist = o.saveHistory;
        const first = hist[0]?.balance ?? 0;
        const ff = [1, 5, 10].map((years) => ({
          years,
          value: savingsAfter(save, apr, cap, years),
        }));

        return (
          <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
            <Card tint={`${colors.green}14`} style={{ gap: space.lg }}>
              <Row wrap gap={space.xl} style={{ justifyContent: 'space-between' }}>
                <Stat label="In Save" cents={save} />
                <View style={{ gap: 2 }}>
                  <T variant="caption">INTEREST RATE</T>
                  <T variant="title" color={colors.green}>{pct(apr / 12)} every {period}</T>
                  <T variant="caption">{pct(apr)} a year in game time</T>
                </View>
                <Stat label="Interest earned" cents={o.interestEarnedCents} sub="money you didn't have to work for ✨" />
              </Row>
              {growth ? <T variant="label" color={colors.green}>✨ Next interest: about +{fmt(growth)}</T> : null}
              {cap ? <T variant="caption">That rate is for your first {fmt(cap, { noCents: Number.isInteger(toUnits(cap)) })} in Save. Money above that earns {pct(overCapApr(apr))} a year.</T> : null}
              {!readOnly ? (
                <Row wrap gap={space.sm}>
                  <Button mood="play" icon="⬇️" title="Move money in" onPress={() => go('/play/move', { from: 'SPEND', to: 'SAVE' })} style={{ flexGrow: 1 }} />
                  <Button mood="play" kind="secondary" icon="⬆️" title="Take money out" onPress={() => go('/play/move', { from: 'SAVE', to: 'SPEND' })} style={{ flexGrow: 1 }} />
                </Row>
              ) : null}
              {o.member.settings?.matchPercent ? (
                <T variant="caption" color={colors.green}>
                  🤝 Family match: for every {fmt(scaled(100))} you move into Save, your family adds {fmt(Math.round(o.member.settings.matchPercent * scaled(100)))} at the end of the month (up to {fmt(o.member.settings.matchCapCents)}).
                </T>
              ) : null}
            </Card>

            <Card style={{ gap: space.md }}>
              <KidGoals userId={userId} readOnly={readOnly} saveCents={save} />
            </Card>

            <Columns>
              <Card style={{ gap: space.md }}>
                <SectionTitle emoji="📈">My savings so far</SectionTitle>
                {hist.length > 1 ? (
                  <LineChart
                    height={200}
                    xLabels={hist.map((h) => `M${h.month}`)}
                    series={[{ label: 'Save balance', color: colors.green, data: hist.map((h) => h.balance), fill: true }]}
                    accessibilityLabel={`Save balance went from ${fmt(first)} to ${fmt(save)}`}
                  />
                ) : (
                  <ChartFallback text="Your chart appears after your first game month in Save." />
                )}
                <Takeaway>
                  {save > first
                    ? `Your Save bucket grew ${fmt(save - first)} since month ${hist[0]?.month ?? 0} — part of that is interest doing the work.`
                    : say(band, { young: 'Put some money in Save and watch this line climb!', mid: 'Money in Save earns interest every game month — add some to see the line climb.' })}
                </Takeaway>
              </Card>

              <Card style={{ gap: space.md }}>
                <SectionTitle emoji="⏩">Fast-forward</SectionTitle>
                <T variant="caption">If you leave {fmt(save)} in Save and don't touch it…</T>
                <Grid cols={3} phoneCols={3} gap={space.sm}>
                  {ff.map((f) => (
                    <View key={f.years} style={{ backgroundColor: `${colors.green}14`, borderRadius: 12, padding: space.md, gap: 2, alignItems: 'center' }}>
                      <T variant="caption">{f.years} year{f.years > 1 ? 's' : ''}</T>
                      <T variant="heading" color={colors.green} style={{ fontVariant: ['tabular-nums'] }}>{fmt(f.value, { compact: f.value >= 100000 })}</T>
                      <T variant="caption">+{fmt(f.value - save, { compact: true })}</T>
                    </View>
                  ))}
                </Grid>
                <Takeaway>
                  {save > 0
                    ? `Waiting 10 years turns ${fmt(save)} into about ${fmt(ff[2]!.value)} without adding a cent.`
                    : 'Even a little money grows when you give it time — try adding some!'}
                </Takeaway>
              </Card>
            </Columns>

            <Card style={{ gap: space.md }}>
              <SectionTitle emoji="🧮">Compound vs simple interest</SectionTitle>
              <T>
                {say(band, {
                  young: 'Simple interest only pays you on your first deposit. Compound interest also pays you on the interest you already earned!',
                  mid: 'Simple interest pays only on what you put in. Compound interest pays on your interest too, so it snowballs.',
                  teen: 'Compounding reinvests every interest payment, so growth accelerates over time. Play with the numbers:',
                })}
              </T>
              <ExplainerBoundary>
                <CompoundVsSimple band={band} deposit={save > 0 ? save : scaled(10000)} rate={cap ? overCapApr(apr) : Math.min(apr || 0.05, 0.15)} years={10} />
              </ExplainerBoundary>
            </Card>
          </Page>
        );
      }}
    </QueryGate>
  );
}
