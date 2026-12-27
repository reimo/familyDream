import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { CheckIn } from '@familydream/schemas';
import { Avatar, Button, Card, Divider, ProgressBar, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, Grid, Page, QueryView, SectionHeader, TextLink } from '@/components/shell/Page';
import { ApprovalRow } from '@/components/real/ApprovalCard';
import { useDecide } from '@/components/real/approvals';
import { CashOwedList, StoreOwedList } from '@/components/family/CashOwed';
import { money } from '@/components/real/format';
import { timeAgo } from '@/features/notifications/util';

/** The weekly sit-down: approvals, cash to hand over, and each kid's last month on one screen. */
export default function CheckInScreen() {
  const q = useApiQuery('checkIn');
  const decide = useDecide();
  const complete = useApiMutation('completeCheckIn', { invalidate: ['checkIn', 'family'] });
  const [done, setDone] = useState(false);

  return (
    <Page
      eyebrow="Family"
      title="Weekly check-in"
      subtitle={q.data?.lastCheckInAt ? `Ten minutes together. Last one: ${timeAgo(q.data.lastCheckInAt)}.` : 'Ten minutes together, once a week. Sit down with the kids and go through it.'}
      back="/family"
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      <QueryView query={q}>
        {(c) => (
          <>
            <Grid columns={2}>
              <Card>
                <SectionHeader title="1. Say yes or no" />
                <FormError error={decide.error} />
                {c.approvals.length === 0 ? <T>✅ Nothing waiting.</T> : c.approvals.map((it, i) => (
                  <View key={`${it.kind}-${it.id}`}>
                    {i ? <Divider /> : null}
                    <ApprovalRow item={it} onDecide={(decision) => decide.mutate({ item: it, decision })} />
                  </View>
                ))}
              </Card>
              <Card>
                <SectionHeader title="2. Hand over cash and rewards" />
                {c.cashOwed.length === 0 ? <T>✅ You don't owe anyone cash.</T> : <CashOwedList items={c.cashOwed} />}
                {c.storeOwed.length ? <><Divider /><StoreOwedList items={c.storeOwed} /></> : null}
              </Card>
            </Grid>
            <SectionHeader title="3. Talk about it" />
            {c.kids.length === 0 ? <Card><T>Add a kid to see how they're doing here.</T></Card> : null}
            <Grid columns={2}>{c.kids.map((k) => <KidCard key={k.member.id} kid={k} />)}</Grid>
            <Card style={{ gap: space.md }}>
              <FormError error={complete.error} />
              {done ? <T variant="label" color={colors.positive}>✅ Done for this week. We'll remind you in seven days.</T> : null}
              <Row wrap>
                <Button
                  title={done ? 'Back to Family' : 'We did our check-in'}
                  loading={complete.isPending}
                  onPress={() => (done ? router.replace('/family') : complete.mutate({}, { onSuccess: () => setDone(true) }))}
                />
              </Row>
            </Card>
          </>
        )}
      </QueryView>
    </Page>
  );
}

function KidCard({ kid }: { kid: CheckIn['kids'][number] }) {
  const { member: m, recap: r, goals, choresOpen, loanDueCents, lesson } = kid;
  const active = goals.filter((g) => !g.achievedAt);
  return (
    <Card style={{ gap: space.md }}>
      <Row gap={space.md}>
        <Avatar emoji={m.avatar} size={44} bg={colors.play.tint} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{m.displayName}</T>
          <T variant="caption">{r.month < 0 ? 'First month still going' : `Last game month (month ${r.month})`}</T>
        </View>
        <TextLink title="Game" onPress={() => router.push({ pathname: '/play', params: { userId: m.id } } as unknown as Href)} />
      </Row>
      {r.month >= 0 ? (
        <Row wrap gap={space.lg}>
          <Fact label="Earned" value={money(r.allowanceCents + r.earnedCents)} />
          <Fact label="Saved" value={money(r.savedCents)} />
          <Fact label="Spent" value={money(r.spentCents)} />
          <Fact label="Given" value={money(r.givenCents)} />
          <Fact label="Growth" value={money(r.interestCents + r.matchCents)} />
        </Row>
      ) : null}
      {active.map((g) => (
        <View key={g.id} style={{ gap: 4 }}>
          <T variant="caption">{g.emoji} {g.name}: {money(g.progressCents)} of {money(g.targetCents)}</T>
          <ProgressBar value={g.targetCents ? Math.min(1, g.progressCents / g.targetCents) : 0} color={colors.green} />
        </View>
      ))}
      <View style={{ gap: 4 }}>
        {choresOpen.length ? <Line emoji="🧹" text={`Still to do: ${choresOpen.map((x) => x.title).join(', ')}`} /> : null}
        {loanDueCents > 0 ? <Line emoji="📆" text={`Loan payment due this month: ${money(loanDueCents)}`} /> : null}
        {lesson ? <Line emoji={lesson.emoji} text={`Read together next: “${lesson.title}” (${lesson.minutes} min)`} /> : null}
        <Line emoji="💬" text={question(kid)} />
      </View>
    </Card>
  );
}

/** one conversation starter, picked from what actually happened */
function question({ recap: r, goals, loanDueCents }: CheckIn['kids'][number]): string {
  if (r.month < 0) return 'Ask: what would you like to save for first?';
  if (loanDueCents > 0) return 'Ask: how will you make sure the loan payment is ready?';
  if (r.savedCents < 0) return 'Ask: you took money out of Save. What was it for, and was it worth it?';
  if (r.spentCents > r.allowanceCents + r.earnedCents) return 'Ask: you spent more than came in. What would you do the same next time?';
  const near = goals.find((g) => !g.achievedAt && g.progressCents >= g.targetCents * 0.75);
  if (near) return `Ask: you're close to “${near.name}”. How did you get this far?`;
  if (r.spentCents === 0) return 'Ask: you spent nothing. Was that on purpose?';
  return 'Ask: which thing you bought made you happiest?';
}

function Line({ emoji, text }: { emoji: string; text: string }) {
  return (
    <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
      <Text>{emoji}</Text>
      <T style={{ flex: 1 }}>{text}</T>
    </Row>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <T variant="caption">{label.toUpperCase()}</T>
      <T variant="label" color={colors.ink} style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
    </View>
  );
}
