import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, EmptyState, Row, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, FormError, LoadingCards, Page } from '@/components/shell/Page';
import { confirmAction } from '@/components/shell/AccountButton';
import { TransactionForm } from '@/components/real/TransactionForm';
import { money } from '@/components/real/format';
import { accountHref } from '@/components/real/links';

const TXN_QUERIES = ['listTransactions', 'listAccounts', 'realDashboard'] as const;

/**
 * Edit or delete one transaction. There is no single-transaction endpoint, so we look it up in the
 * (account-scoped when `accountId` is passed) transaction list, which is usually already cached.
 */
export default function EditTransaction() {
  const { id, accountId } = useLocalSearchParams<{ id: string; accountId?: string }>();
  const accounts = useApiQuery('listAccounts');
  const txns = useApiQuery('listTransactions', { query: accountId ? { accountId, limit: 500 } : { limit: 500 } });
  const update = useApiMutation('updateTransaction', { invalidate: [...TXN_QUERIES] });
  const remove = useApiMutation('deleteTransaction', { invalidate: [...TXN_QUERIES] });

  const txn = txns.data?.find((t) => t.id === id);
  const back = accountId ? accountHref(accountId) : txn ? accountHref(txn.accountId) : '/real/accounts';
  const leave = () => (router.canGoBack() ? router.back() : router.replace(back));

  const error = txns.error ?? accounts.error;
  return (
    <Page title="Edit transaction" subtitle={txn ? `${txn.description} · ${money(txn.amountCents, { signed: true })}` : undefined} back={back}>
      {error && !(txns.data && accounts.data) ? <ErrorCard error={error} onRetry={() => { void txns.refetch(); void accounts.refetch(); }} /> : null}
      {(txns.isPending || accounts.isPending) && !error ? <LoadingCards count={1} /> : null}
      {txns.data && accounts.data && !txn ? (
        <Card><EmptyState emoji="🔍" title="Transaction not found" body="It may have been deleted, or it's too old to edit here." /></Card>
      ) : null}
      {txn && accounts.data ? (
        <Card style={{ gap: space.lg }}>
          <TransactionForm
            key={txn.id}
            accountId={txn.accountId}
            initial={txn}
            accounts={accounts.data}
            submitLabel="Save changes"
            submitting={update.isPending}
            error={update.error}
            onCancel={leave}
            onSubmit={(body) => update.mutate({ params: { id: txn.id }, body }, { onSuccess: leave })}
          />
          <FormError error={remove.error} />
          <Row>
            <Button
              title="Delete transaction"
              kind="danger"
              loading={remove.isPending}
              onPress={() =>
                confirmAction('Delete transaction?', `${txn.description} · ${money(txn.amountCents, { signed: true })}`, 'Delete', () =>
                  remove.mutate({ params: { id: txn.id } }, { onSuccess: () => router.replace(accountHref(txn.accountId)) }),
                )
              }
            />
          </Row>
        </Card>
      ) : null}
    </Page>
  );
}
