import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, EmptyState, Row, T, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, FormError, LoadingCards, Page, SectionHeader, TextLink } from '@/components/shell/Page';
import { confirmAction } from '@/components/shell/AccountButton';
import { TransactionForm } from '@/components/real/TransactionForm';
import { money } from '@/components/real/format';
import { accountHref } from '@/components/real/links';
import { REAL_QUERIES } from '@/components/real/transfers';

/**
 * Edit or delete one transaction. There is no single-transaction endpoint, so we look it up in the
 * (account-scoped when `accountId` is passed) transaction list, which is usually already cached.
 */
export default function EditTransaction() {
  const { id, accountId } = useLocalSearchParams<{ id: string; accountId?: string }>();
  const accounts = useApiQuery('listAccounts');
  const txns = useApiQuery('listTransactions', { query: accountId ? { accountId, limit: 500 } : { limit: 500 } });
  const update = useApiMutation('updateTransaction', { invalidate: [...REAL_QUERIES] });
  const remove = useApiMutation('deleteTransaction', { invalidate: [...REAL_QUERIES] });
  const unlink = useApiMutation('unlinkTransfer', { invalidate: [...REAL_QUERIES] });

  const txn = txns.data?.find((t) => t.id === id);
  const partner = accounts.data?.find((a) => a.id === txn?.transferAccountId);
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
      {txn?.transferId ? (
        <Card style={{ gap: space.sm }}>
          <SectionHeader title="🔁 Part of a transfer" action={partner ? <TextLink title={partner.name} onPress={() => router.push(accountHref(partner.id))} /> : null} />
          <T>
            {txn.amountCents < 0 ? 'This money went to' : 'This money came from'} {partner?.name ?? 'another of your accounts'}.
            {' '}To change the amount or accounts, unlink it first.
          </T>
          <FormError error={unlink.error} />
          <Row wrap>
            <Button title="Not a transfer? Unlink" kind="secondary" loading={unlink.isPending} onPress={() => unlink.mutate({ body: { transactionId: txn.id } })} />
          </Row>
        </Card>
      ) : null}
      {txn && accounts.data ? (
        <Card style={{ gap: space.lg }}>
          <TransactionForm
            key={`${txn.id}-${txn.transferId ?? ''}`}
            linked={!!txn.transferId}
            accountId={txn.accountId}
            initial={txn}
            accounts={accounts.data}
            submitLabel="Save changes"
            submitting={update.isPending}
            error={update.error}
            onCancel={leave}
            onSubmit={(body) => update.mutate({ params: { id: txn.id }, body: txn.transferId ? { date: body.date, description: body.description } : body }, { onSuccess: leave })}
          />
          <FormError error={remove.error} />
          <Row wrap>
            <Button
              title={txn.transferId ? 'Delete both sides' : 'Delete transaction'}
              kind="danger"
              loading={remove.isPending}
              onPress={() =>
                confirmAction(txn.transferId ? 'Delete both sides of this transfer?' : 'Delete transaction?', `${txn.description} · ${money(txn.amountCents, { signed: true })}`, 'Delete', () =>
                  remove.mutate({ params: { id: txn.id }, ...(txn.transferId ? { query: { both: 'true' as const } } : {}) }, { onSuccess: () => router.replace(accountHref(txn.accountId)) }),
                )
              }
            />
          </Row>
        </Card>
      ) : null}
    </Page>
  );
}
