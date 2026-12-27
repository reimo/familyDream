import { Text, View } from 'react-native';
import { Button, Card, Pill, Row, T, colors, font, space } from '@familydream/ui';
import type { Bucket } from '@familydream/schemas';
import { AchievementCelebration, ActivityList, BucketCard, LevelBadge, PendingNotice } from '@/features/game/components';
import { RecapCard } from '@/features/game/Recap';
import { featureOn, useBand, useCelebrateAchievements, useGame, useGo, useViewing, walletOf } from '@/features/game/hooks';
import { Columns, Grid, NavCard, Page, QueryGate, SectionTitle, useWide } from '@/features/shared/layout';
import { Banner } from '@/features/shared/controls';
import { AccountButton } from '@/components/shell/AccountButton';
import { useWindowDimensions } from 'react-native';
import { nextInterest, periodName } from '@/components/real/savings';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmt, pct, say } from '@/features/shared/util';

export default function PlayHome() {
  const { width: winWidth } = useWindowDimensions();
  const { userId, readOnly } = useViewing();
  const q = useGame(userId);
  const go = useGo(userId);
  const store = useApiQuery('listStoreItems');
  const period = periodName(useAuth().family?.gameClockMode);
  const band = useBand(q.data?.member);
  const { wide } = useWide();
  const celebrate = useCelebrateAchievements(q.data?.newAchievements, !readOnly);

  return (
    <QueryGate loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}>
      {() => {
        const o = q.data!;
        const m = o.member;
        const on = (f: Parameters<typeof featureOn>[1]) => featureOn(m, f);
        const buckets = (['SPEND', 'SAVE', 'GIVE', 'INVEST'] as Bucket[]).filter((b) => b === 'SPEND' || on(b === 'SAVE' ? 'save' : b === 'GIVE' ? 'give' : 'invest'));
        const activeLoans = o.loans.filter((l) => l.status === 'ACTIVE');
        const young = band === '6-9';
        const width = winWidth;
        const growth = nextInterest(walletOf(o, 'SAVE'), o.savingsApr, o.savingsCapCents);
        const rewards = (store.data ?? []).filter((it) => !it.hidden);

        return (
          <Page topInset onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
            {readOnly ? (
              <Banner emoji="👀" color={colors.blue} title={`Viewing ${m.displayName}'s game`} body="Read-only: you can look around, but only they can make moves." />
            ) : null}

            <Card tint={colors.play.tint} style={{ gap: space.lg }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} wrap>
                <Row gap={space.md} style={{ flexShrink: 1 }}>
                  <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 34 }} accessibilityLabel="Avatar">{m.avatar}</Text>
                  </View>
                  <View style={{ flexShrink: 1 }}>
                    <T variant="title">{readOnly ? m.displayName : `Hi, ${m.displayName}! 👋`}</T>
                    <T variant="caption">{say(band, { young: "Let's grow your money!", mid: 'Ready to make some smart money moves?', teen: 'Your play money, your strategy.', adult: 'Your own play wallet — try the moves before the kids do.' })}</T>
                  </View>
                </Row>
                <Row gap={space.sm}>
                  <Pill text={`📅 Month ${o.gameMonth}`} color={colors.purple} bg={colors.surface} />
                  {!readOnly && width < 1024 ? <AccountButton /> : null}
                </Row>
              </Row>
              <View style={{ flexDirection: wide ? 'row' : 'column', gap: space.lg }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="caption">ALL MY MONEY</T>
                  <Text style={{ fontSize: 40, fontWeight: font.weight.heavy, color: colors.ink, fontVariant: ['tabular-nums'] }} accessibilityLabel={`Total ${fmt(o.totalCents)}`}>{fmt(o.totalCents)}</Text>
                  {on('save') ? <T variant="caption">Save earns {pct(o.savingsApr / 12)} every {period}{growth ? ` · about +${fmt(growth)} next time` : ''} · {fmt(o.interestEarnedCents)} interest so far</T> : null}
                </View>
                <View style={{ flex: 1 }}><LevelBadge xp={o.xp} /></View>
              </View>
            </Card>

            {!readOnly ? <AchievementCelebration ids={celebrate.ids} onDismiss={celebrate.dismiss} /> : null}
            <PendingNotice count={o.pendingCount} young={young} />

            <Grid cols={buckets.length} phoneCols={2}>
              {buckets.map((b) => (
                <BucketCard
                  key={b}
                  bucket={b}
                  cents={walletOf(o, b)}
                  onPress={b === 'SAVE' ? () => go('/play/save') : b === 'INVEST' ? () => go('/play/invest') : !readOnly && b === 'GIVE' ? () => go('/play/give') : !readOnly && b === 'SPEND' ? () => go('/play/spend') : undefined}
                />
              ))}
            </Grid>

            {!readOnly ? (
              <Row wrap gap={space.sm}>
                <Button mood="play" icon="🔀" title="Move money" onPress={() => go('/play/move')} style={{ flexGrow: 1 }} />
                <Button mood="play" kind="secondary" icon="🛍️" title="Spend" onPress={() => go('/play/spend')} style={{ flexGrow: 1 }} />
                {on('give') ? <Button mood="play" kind="secondary" icon="💝" title="Give" onPress={() => go('/play/give')} style={{ flexGrow: 1 }} /> : null}
              </Row>
            ) : null}

            <RecapCard userId={userId} />

            <Columns>
              <View style={{ gap: space.md }}>
                <SectionTitle emoji="🎯">Explore</SectionTitle>
                {on('save') ? <NavCard emoji="🐷" color={colors.bucket.SAVE} title="Save" body={say(band, { young: 'Watch your money grow!', mid: 'See interest grow your savings', teen: 'Compound interest & fast-forward' })} onPress={() => go('/play/save')} /> : null}
                {on('borrow') ? (
                  <NavCard emoji="🏦" color={colors.blue} title="Family Bank" body={activeLoans.length ? `${activeLoans.length} active loan${activeLoans.length > 1 ? 's' : ''} · credit ${o.credit.score}` : `Credit score ${o.credit.score} · ${o.credit.band}`} onPress={() => go('/play/borrow')} />
                ) : null}
                {on('invest') ? <NavCard emoji="🌱" color={colors.bucket.INVEST} title="Invest" body={o.holdings.length ? `${o.holdings.length} fund${o.holdings.length > 1 ? 's' : ''} · ${fmt(o.holdings.reduce((s, h) => s + h.valueCents, 0))}` : 'Try the three play funds'} onPress={() => go('/play/invest')} /> : null}
                {on('budget') ? <NavCard emoji="📋" color={colors.teal} title="Budget" body="Plan this month's money" onPress={() => go('/play/budget')} /> : null}
                {m.role === 'CHILD' && rewards.length ? <NavCard emoji="🏪" color={colors.orange} title="Family store" body={say(band, { young: 'Get something fun with your money!', mid: `${rewards.length} reward${rewards.length > 1 ? 's' : ''} to buy with Spend money` })} onPress={() => go('/play/store')} /> : null}
                {m.role === 'CHILD' && m.settings?.cashOut ? <NavCard emoji="💵" color={colors.green} title="Cash" body={say(band, { young: 'Swap play money for real money!', mid: 'Swap Spend money for real cash' })} onPress={() => go('/play/cash')} /> : null}
              </View>
              <Card style={{ gap: space.sm }}>
                <SectionTitle emoji="🕑">Recent activity</SectionTitle>
                <ActivityList txns={o.recentTxns.slice(0, 8)} />
              </Card>
            </Columns>
          </Page>
        );
      }}
    </QueryGate>
  );
}
