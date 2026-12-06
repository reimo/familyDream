import { router, useLocalSearchParams } from 'expo-router';
import { Card, EmptyState } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, LoadingCards, Page } from '@/components/shell/Page';
import { confirmAction } from '@/components/shell/AccountButton';
import { AccountForm } from '@/components/real/AccountForm';

export default function EditAccount() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const accounts = useApiQuery('listAccounts');
  const update = useApiMutation('updateAccount', { invalidate: ['listAccounts', 'realDashboard'] });
  const remove = useApiMutation('deleteAccount', { invalidate: ['listAccounts', 'realDashboard', 'listTransactions'] });
  const account = accounts.data?.find((a) => a.id === id);
  const back = { pathname: '/real/accounts/[id]', params: { id } } as const;

  return (
    <Page title={account ? `Edit ${account.name}` : 'Edit account'} back={back}>
      {accounts.error && !accounts.data ? <ErrorCard error={accounts.error} onRetry={() => accounts.refetch()} /> : null}
      {!accounts.data && !accounts.error ? <LoadingCards count={1} /> : null}
      {accounts.data && !account ? <Card><EmptyState emoji="🔍" title="Account not found" /></Card> : null}
      {account ? (
        <AccountForm
          key={account.id}
          initial={account}
          submitLabel="Save changes"
          submitting={update.isPending}
          error={update.error ?? remove.error}
          onSubmit={(body) => update.mutate({ params: { id: account.id }, body }, { onSuccess: () => (router.canGoBack() ? router.back() : router.replace(back)) })}
          deleting={remove.isPending}
          onDelete={() =>
            confirmAction('Delete this account?', `${account.name} and its transactions will be removed. This can't be undone.`, 'Delete', () =>
              remove.mutate({ params: { id: account.id } }, { onSuccess: () => router.replace('/real/accounts') }),
            )
          }
        />
      ) : null}
    </Page>
  );
}
