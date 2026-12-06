import { router } from 'expo-router';
import { useApiMutation } from '@/lib/api';
import { Page } from '@/components/shell/Page';
import { AccountForm } from '@/components/real/AccountForm';

export default function NewAccount() {
  const create = useApiMutation('createAccount', { invalidate: ['listAccounts', 'realDashboard'] });
  return (
    <Page title="Add account" back="/real/accounts">
      <AccountForm
        submitLabel="Save account"
        submitting={create.isPending}
        error={create.error}
        onSubmit={(body) => create.mutate({ body }, { onSuccess: (a) => router.replace({ pathname: '/real/accounts/[id]', params: { id: a.id } }) })}
      />
    </Page>
  );
}
