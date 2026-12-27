import { Text, View } from 'react-native';
import type { Chore } from '@familydream/schemas';
import { Button, Card, EmptyState, Pill, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FeatureLocked } from '@/features/game/components';
import { errorMessage, featureOn, useBand, useGame, useViewing } from '@/features/game/hooks';
import { Grid, Page, QueryGate, SectionTitle } from '@/features/shared/layout';
import { Banner } from '@/features/shared/controls';
import { fmt, say } from '@/features/shared/util';

const ORDER: Record<Chore['status'], number> = { OPEN: 0, DONE: 1, PAID: 2 };

export default function ChoresScreen() {
  const { userId, readOnly } = useViewing();
  const { isParent, user } = useAuth();
  const q = userId ? { query: { userId } } : {};
  // without an id a parent would get the whole family's chores, which are managed on the Family screens
  const mine = isParent && !userId && user ? { query: { userId: user.id } } : q;
  const chores = useApiQuery('listChores', mine);
  const txns = useApiQuery('gameTxns', q);
  const game = useGame(userId);
  const band = useBand(game.data?.member);

  return (
    <QueryGate loading={chores.isLoading} error={chores.error} onRetry={() => chores.refetch()}>
      {() => {
        if (game.data && !featureOn(game.data.member, 'chores')) return <FeatureLocked feature="Chores" />;
        const list = (chores.data ?? []).filter((c) => !c.paused).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
        const earned = (txns.data ?? []).filter((t) => t.type === 'CHORE' && t.status === 'POSTED').reduce((s, t) => s + t.amountCents, 0);
        const open = list.filter((c) => c.status === 'OPEN');
        const waiting = list.filter((c) => c.status === 'DONE');
        const openValue = open.reduce((s, c) => s + c.rewardCents, 0);
        return (
          <Page onRefresh={() => { chores.refetch(); txns.refetch(); }} refreshing={chores.isRefetching}>
            <Card tint={colors.play.tint} style={{ gap: space.sm }}>
              <Row wrap gap={space.xl}>
                <View><T variant="caption">EARNED FROM CHORES</T><T variant="title" color={colors.green}>{fmt(earned)}</T></View>
                <View><T variant="caption">STILL TO EARN</T><T variant="title">{fmt(openValue)}</T></View>
              </Row>
              <T variant="caption">{say(band, { young: 'Do a job, tap "I did it!", and a grown-up will pay you. 💪', mid: 'Finish a chore, mark it done, and get paid when a grown-up checks it.', teen: 'Earn by doing — marked chores get paid after a parent approves.' })}</T>
            </Card>

            {waiting.length ? <Banner emoji="⏳" color={colors.yellow} title="Waiting for a grown-up to approve" body={`${waiting.length} chore${waiting.length > 1 ? 's' : ''} worth ${fmt(waiting.reduce((s, c) => s + c.rewardCents, 0))}`} /> : null}

            {list.length === 0 ? (
              <Card>
                <EmptyState emoji="🧹" title="No chores yet" body={isParent && !userId ? 'Chores are for kids — add them for each child from the Family screen.' : 'Ask a grown-up to add some chores you can do to earn money.'} />
              </Card>
            ) : (
              <>
                <SectionTitle emoji="📝">My chores</SectionTitle>
                <Grid cols={2} phoneCols={1}>
                  {list.map((c) => <ChoreCard key={c.id} chore={c} readOnly={readOnly} />)}
                </Grid>
              </>
            )}
          </Page>
        );
      }}
    </QueryGate>
  );
}

function ChoreCard({ chore, readOnly }: { chore: Chore; readOnly: boolean }) {
  const done = useApiMutation('completeChore');
  const status = chore.status;
  return (
    <Card style={{ gap: space.sm, opacity: status === 'PAID' ? 0.75 : 1, borderLeftWidth: 5, borderLeftColor: status === 'OPEN' ? colors.purple : status === 'DONE' ? colors.yellow : colors.green }}>
      <Row gap={space.md}>
        <Text style={{ fontSize: 34 }}>{chore.emoji}</Text>
        <View style={{ flex: 1, gap: 4 }}>
          <T variant="heading">{chore.title}</T>
          <Row gap={space.xs} wrap>
            <Pill text={`+${fmt(chore.rewardCents)}`} color={colors.green} />
            {chore.recurring ? <Pill text="🔁 Every month" color={colors.blue} /> : null}
            {status === 'DONE' ? <Pill text="Waiting for approval" color={colors.orange} /> : null}
            {status === 'PAID' ? <Pill text="Paid ✓" color={colors.green} /> : null}
          </Row>
        </View>
      </Row>
      {status === 'OPEN' && !readOnly ? (
        <Button mood="play" title="I did it!" icon="🙌" loading={done.isPending} onPress={() => done.mutate({ params: { id: chore.id } })} />
      ) : null}
      {done.error ? <T variant="caption" color={colors.negative}>{errorMessage(done.error)}</T> : null}
    </Card>
  );
}
