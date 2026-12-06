import { router } from 'expo-router';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { Page } from '@/components/shell/Page';
import { GoalForm } from '@/components/real/GoalForm';

export default function NewGoal() {
  const accounts = useApiQuery('listAccounts');
  const create = useApiMutation('createGoal', { invalidate: ['listGoals', 'realDashboard'] });
  return (
    <Page title="New goal" back="/real/goals">
      <GoalForm
        accounts={accounts.data ?? []}
        submitting={create.isPending}
        error={create.error}
        onCancel={() => (router.canGoBack() ? router.back() : router.replace('/real/goals'))}
        onSubmit={(body) => create.mutate({ body }, { onSuccess: () => router.replace('/real/goals') })}
      />
    </Page>
  );
}
