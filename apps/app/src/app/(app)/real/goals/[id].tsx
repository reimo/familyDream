import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, EmptyState, Field, Row, T, colors, space, inUnit, withSymbol, example } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, FormError, LoadingCards, Page, SectionHeader } from '@/components/shell/Page';
import { confirmAction } from '@/components/shell/AccountButton';
import { GoalForm } from '@/components/real/GoalForm';
import { GoalRow } from '@/components/real/rows';
import { money, parseDollarsToCents } from '@/components/real/format';

const GOAL_QUERIES = ['listGoals', 'realDashboard'] as const;

export default function GoalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goals = useApiQuery('listGoals');
  const accounts = useApiQuery('listAccounts');
  const update = useApiMutation('updateGoal', { invalidate: [...GOAL_QUERIES] });
  const contribute = useApiMutation('contributeToGoal', { invalidate: [...GOAL_QUERIES] });
  const remove = useApiMutation('deleteGoal', { invalidate: [...GOAL_QUERIES] });
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState('');
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const goal = goals.data?.find((g) => g.id === id);

  if (goals.error && !goals.data) return <Page title="Goal" back="/real/goals"><ErrorCard error={goals.error} onRetry={() => goals.refetch()} /></Page>;
  if (!goals.data) return <Page title="Goal" back="/real/goals"><LoadingCards count={2} /></Page>;
  if (!goal) {
    return (
      <Page title="Goal not found" back="/real/goals">
        <Card><EmptyState emoji="🔍" title="We couldn't find that goal" body="It may have been deleted." /></Card>
      </Page>
    );
  }

  const cents = parseDollarsToCents(amount);
  const amountError = touched && (cents == null || cents <= 0) ? `Enter an amount like ${example(5000)}` : null;
  const tooMuch = cents != null && cents > goal.savedCents;

  const move = (sign: 1 | -1) => {
    setTouched(true);
    setNotice(null);
    if (cents == null || cents <= 0) return;
    contribute.mutate(
      { params: { id: goal.id }, body: { amountCents: sign * cents } },
      {
        onSuccess: (g) => {
          setAmount('');
          setTouched(false);
          setNotice(`${sign > 0 ? 'Added' : 'Withdrew'} ${money(cents)} — ${money(g.savedCents)} saved now.`);
        },
      },
    );
  };

  return (
    <Page
      eyebrow="Savings goal"
      title={`${goal.emoji || '🎯'} ${goal.name}`}
      back="/real/goals"
      onRefresh={() => goals.refetch()}
      refreshing={goals.isRefetching}
      actions={!editing ? <Button title="Edit" kind="secondary" onPress={() => setEditing(true)} /> : null}
    >
      <Card>
        <GoalRow goal={goal} />
        {goal.savedCents < goal.targetCents ? (
          <T variant="caption">{money(goal.targetCents - goal.savedCents)} to go.</T>
        ) : (
          <T variant="caption" color={colors.green}>Target reached{goal.savedCents > goal.targetCents ? ` — ${money(goal.savedCents - goal.targetCents)} over` : ''}!</T>
        )}
        {goal.linkedBalanceCents != null ? (
          <T variant="caption">
            Linked to {accounts.data?.find((a) => a.id === goal.linkedAccountId)?.name ?? 'an account'}, which holds {money(goal.linkedBalanceCents)}
            {goal.linkedGoalsCents !== goal.savedCents ? `. All goals on it add up to ${money(goal.linkedGoalsCents ?? 0)}` : ''}.
          </T>
        ) : null}
      </Card>

      <Card style={{ gap: space.md }}>
        <SectionHeader title="Add money or withdraw" />
        <T variant="caption">This just updates how much is set aside for the goal — it doesn't move money between accounts.</T>
        <View style={{ maxWidth: 320 }}>
          <Field
            label={withSymbol('Amount')}
            value={amount}
            onChangeText={(v) => { setAmount(v); setNotice(null); }}
            keyboardType="decimal-pad"
            placeholder={example(5000)}
            error={amountError}
            accessibilityLabel={inUnit('Amount') + ' to add or withdraw'}
          />
        </View>
        <FormError error={contribute.error} />
        {notice ? <T color={colors.green} variant="label">{notice}</T> : null}
        <Row wrap>
          <Button title="Add money" icon="＋" onPress={() => move(1)} loading={contribute.isPending} />
          <Button title="Withdraw" icon="−" kind="secondary" disabled={tooMuch || contribute.isPending} onPress={() => move(-1)} />
        </Row>
        {tooMuch ? <T variant="caption">You can withdraw at most {money(goal.savedCents)}.</T> : null}
      </Card>

      {editing ? (
        <View style={{ gap: space.sm }}>
          <SectionHeader title="Edit goal" />
          <GoalForm
            key={goal.id}
            initial={goal}
            accounts={accounts.data ?? []}
            submitLabel="Save changes"
            submitting={update.isPending}
            error={update.error}
            onCancel={() => setEditing(false)}
            onSubmit={({ savedCents: _saved, ...body }) =>
              // savedCents is changed through Add money / Withdraw, never overwritten from a stale form
              update.mutate({ params: { id: goal.id }, body }, { onSuccess: () => setEditing(false) })
            }
          />
        </View>
      ) : null}

      <Card style={{ gap: space.sm }}>
        <FormError error={remove.error} />
        <Button
          title="Delete goal"
          kind="danger"
          loading={remove.isPending}
          style={{ alignSelf: 'flex-start' }}
          onPress={() => confirmAction('Delete goal?', goal.name, 'Delete', () => remove.mutate({ params: { id: goal.id } }, { onSuccess: () => router.replace('/real/goals') }))}
        />
      </Card>
    </Page>
  );
}
