import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Divider, EmptyState, Money, T, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { Grid, Page, QueryView, SectionHeader } from '@/components/shell/Page';
import { AccountRow } from '@/components/real/rows';
import { isLiability } from '@/components/real/format';
import { TransferSuggestions } from '@/components/real/transfers';
import { importHref, transferHref } from '@/components/real/links';

export default function AccountsScreen() {
  const q = useApiQuery('listAccounts');
  return (
    <Page
      title="Accounts"
      subtitle="Manually tracked for now — bank linking can plug in later."
      back="/real"
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
      actions={
        <>
          <Button title="Transfer" icon="🔁" kind="secondary" onPress={() => router.push(transferHref())} />
          <Button title="Import CSV" icon="📄" kind="secondary" onPress={() => router.push(importHref())} />
          <Button title="Add account" icon="＋" onPress={() => router.push('/real/accounts/new')} />
        </>
      }
    >
      <TransferSuggestions limit={10} />
      <QueryView query={q}>
        {(accounts) => {
          if (!accounts.length) {
            return (
              <Card>
                <EmptyState emoji="🏦" title="No accounts yet" body="Add your checking, savings, credit cards and loans to see your net worth." />
                <Button title="Add your first account" onPress={() => router.push('/real/accounts/new')} />
              </Card>
            );
          }
          const assets = accounts.filter((a) => !isLiability(a.type));
          const liabs = accounts.filter((a) => isLiability(a.type));
          const sum = (xs: typeof accounts) => xs.reduce((s, a) => s + a.balanceCents, 0);
          const group = (title: string, xs: typeof accounts, negative: boolean) => (
            <Card>
              <SectionHeader title={title} action={<Money cents={negative ? -sum(xs) : sum(xs)} variant="label" />} />
              {xs.length ? xs.map((a, i) => (
                <View key={a.id}>
                  {i ? <Divider inset={52} /> : null}
                  <AccountRow account={a} onPress={() => router.push({ pathname: '/real/accounts/[id]', params: { id: a.id } })} />
                </View>
              )) : <T>None yet.</T>}
            </Card>
          );
          return (
            <Grid columns={2}>
              {group('Assets', assets, false)}
              {group('Debts', liabs, true)}
            </Grid>
          );
        }}
      </QueryView>
      <View style={{ height: space.sm }} />
    </Page>
  );
}
