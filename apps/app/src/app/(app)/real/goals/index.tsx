import { Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, EmptyState, Money, Row, Stat, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { Grid, Page, QueryView, TextLink } from '@/components/shell/Page';
import { confirmAction } from '@/components/shell/AccountButton';
import { GoalRow } from '@/components/real/rows';
import { money } from '@/components/real/format';
import { goalHref } from '@/components/real/links';

export default function GoalsScreen() {
  const goals = useApiQuery('listGoals');
  const accounts = useApiQuery('listAccounts');
  const del = useApiMutation('deleteGoal', { invalidate: ['listGoals', 'realDashboard'] });
  const accountName = new Map((accounts.data ?? []).map((a) => [a.id, a.name]));

  return (
    <Page
      title="Savings goals"
      subtitle="Name what you're saving for and watch it fill up."
      back="/real"
      onRefresh={() => goals.refetch()}
      refreshing={goals.isRefetching}
      actions={<Button title="Add goal" icon="＋" onPress={() => router.push('/real/goals/new')} />}
    >
      <QueryView query={goals}>
        {(list) => {
          if (!list.length) {
            return (
              <Card>
                <EmptyState emoji="🎯" title="No goals yet" body="An emergency fund of 3–6 months of spending is a great first goal." />
                <Button title="Add your first goal" onPress={() => router.push('/real/goals/new')} />
              </Card>
            );
          }
          const target = list.reduce((s, g) => s + g.targetCents, 0);
          const saved = list.reduce((s, g) => s + g.savedCents, 0);
          return (
            <>
              <Grid columns={3} dense>
                <Card><Stat label="Saved toward goals" cents={saved} /></Card>
                <Card><Stat label="Total targets" cents={target} /></Card>
                <Card><Stat label="Still to go" cents={Math.max(0, target - saved)} /></Card>
              </Grid>
              <Grid columns={2}>
                {list.map((g) => (
                  <Card key={g.id} style={{ gap: space.xs }}>
                    {/* no outer Pressable: the delete button can't nest inside another button (invalid on web) */}
                    <GoalRow
                      goal={g}
                      right={
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete goal ${g.name}`}
                          hitSlop={8}
                          onPress={() => confirmAction('Delete goal?', g.name, 'Delete', () => del.mutate({ params: { id: g.id } }))}
                        >
                          <Text style={{ color: colors.muted, fontSize: 16, padding: 4 }}>✕</Text>
                        </Pressable>
                      }
                    />
                    <Row gap={space.sm} wrap>
                      <T variant="caption">To go:</T>
                      <Money cents={Math.max(0, g.targetCents - g.savedCents)} variant="caption" />
                      {g.linkedAccountId ? <T variant="caption">· Linked to {accountName.get(g.linkedAccountId) ?? 'an account'}</T> : null}
                      {g.targetDate ? <T variant="caption">· {monthlyNeeded(g.targetCents - g.savedCents, g.targetDate)}</T> : null}
                      <TextLink title="Add money · Edit" onPress={() => router.push(goalHref(g.id))} />
                    </Row>
                  </Card>
                ))}
              </Grid>
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}

/** "$210/mo to hit it" based on months until the target date */
function monthlyNeeded(remaining: number, targetDate: string): string {
  if (remaining <= 0) return 'Done!';
  const now = new Date();
  const [y, m] = targetDate.split('-').map(Number) as [number, number];
  const months = (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth());
  if (months <= 0) return 'Target date has passed';
  return `${money(Math.ceil(remaining / months))}/mo to hit it`;
}
