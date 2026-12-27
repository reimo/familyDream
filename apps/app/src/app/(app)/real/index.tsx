import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { BarChart, Button, Card, Divider, EmptyState, Money, Row, Stat, T, colors, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Grid, Page, QueryView, SectionHeader, Split, TextLink } from '@/components/shell/Page';
import { AccountRow, GoalRow, TxnRow } from '@/components/real/rows';
import { TransferSuggestions } from '@/components/real/transfers';
import { isLiability, money, monthLabel } from '@/components/real/format';
import { goalHref, txnHref } from '@/components/real/links';

export default function RealDashboard() {
  const { user } = useAuth();
  const q = useApiQuery('realDashboard');
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <Page
      account
      eyebrow="Real money"
      title={`${greet}${user ? `, ${user.displayName}` : ''}`}
      subtitle="Your family's accounts, cash flow and goals at a glance."
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
      actions={
        <>
          <Button title="Accounts" kind="secondary" onPress={() => router.push('/real/accounts')} />
          <Button title="Debts" kind="secondary" onPress={() => router.push('/real/debts')} />
          <Button title="Goals" kind="secondary" onPress={() => router.push('/real/goals')} />
        </>
      }
    >
      <QueryView query={q}>
        {(d) => {
          const net = d.monthIncomeCents - d.monthSpendingCents;
          const accountName = new Map(d.accounts.map((a) => [a.id, a.name]));
          const assets = d.accounts.filter((a) => !isLiability(a.type));
          const liabilities = d.accounts.filter((a) => isLiability(a.type));
          return (
            <>
              {/* headline numbers */}
              <Card tint={colors.real.primary} style={{ gap: space.lg }}>
                <View style={{ gap: 2 }}>
                  <T variant="caption" color="#C9D3EC">NET WORTH</T>
                  <Money cents={d.netWorthCents} variant="display" style={{ color: '#fff' }} />
                </View>
                <StackBarDark assets={d.assetsCents} liabilities={d.liabilitiesCents} />
                <Row gap={space.xl} wrap>
                  <DarkStat label="Assets" text={money(d.assetsCents)} />
                  <DarkStat label="Liabilities" text={money(d.liabilitiesCents)} />
                </Row>
              </Card>

              <Grid columns={3} dense>
                <Card><Stat label="Income this month" cents={d.monthIncomeCents} /></Card>
                <Card><Stat label="Spending this month" cents={d.monthSpendingCents} /></Card>
                <Card><Stat label="Left over" cents={net} signed sub={net >= 0 ? 'Nice — you spent less than you earned' : 'Spending is ahead of income'} /></Card>
              </Grid>

              <Split
                left={
                  <>
                    <TransferSuggestions />
                    <Card>
                      <SectionHeader title="Cash flow · 6 months" />
                      {d.cashFlowHistory.length ? (
                        <BarChart
                          height={200}
                          data={d.cashFlowHistory.map((m) => ({ label: monthLabel(m.month), value: m.income, compare: m.spending, color: colors.real.accent }))}
                          valueLabel="Income"
                          compareLabel="Spending"
                          accessibilityLabel="Income and spending for the last six months"
                        />
                      ) : <EmptyState emoji="📊" title="No history yet" body="Add transactions to see monthly cash flow." />}
                    </Card>
                    <Card>
                      <SectionHeader title="Recent transactions" action={<TextLink title="Accounts" onPress={() => router.push('/real/accounts')} />} />
                      {d.recentTransactions.length ? d.recentTransactions.slice(0, 8).map((t, i) => (
                        <View key={t.id}>
                          {i ? <Divider inset={48} /> : null}
                          <TxnRow txn={t} accountName={accountName.get(t.accountId)} partnerName={accountName.get(t.transferAccountId ?? '')} onPress={() => router.push(txnHref(t.id))} />
                        </View>
                      )) : <EmptyState emoji="🧾" title="No transactions yet" />}
                    </Card>
                  </>
                }
                right={
                  <>
                    <Card>
                      <SectionHeader title="Spending by category" />
                      {d.spendingByCategory.length ? (
                        <BarChart
                          orientation="horizontal"
                          data={[...d.spendingByCategory].sort((a, b) => b.amount - a.amount).slice(0, 7).map((c) => ({ label: c.category, value: Math.abs(c.amount) }))}
                          formatY={(v) => money(v, { compact: true })}
                          accessibilityLabel="Spending by category this month"
                        />
                      ) : <T>No spending recorded this month.</T>}
                    </Card>
                    <Card>
                      <SectionHeader title="Goals" action={<TextLink title="All goals" onPress={() => router.push('/real/goals')} />} />
                      {d.goals.length ? d.goals.map((g) => (
                        <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={`Open goal ${g.name}`} onPress={() => router.push(goalHref(g.id))} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                          <GoalRow goal={g} />
                        </Pressable>
                      )) : (
                        <EmptyState emoji="🎯" title="No goals yet" body="Set a savings goal like an emergency fund." />
                      )}
                    </Card>
                    <Card>
                      <SectionHeader title="Accounts" action={<TextLink title="Manage" onPress={() => router.push('/real/accounts')} />} />
                      {[...assets, ...liabilities].map((a, i) => (
                        <View key={a.id}>
                          {i ? <Divider inset={52} /> : null}
                          <AccountRow account={a} onPress={() => router.push({ pathname: '/real/accounts/[id]', params: { id: a.id } })} />
                        </View>
                      ))}
                      {d.accounts.length === 0 ? <EmptyState emoji="🏦" title="No accounts yet" body="Add your checking, savings, cards and loans." /> : null}
                    </Card>
                  </>
                }
              />
            </>
          );
        }}
      </QueryView>
    </Page>
  );
}

function DarkStat({ label, text }: { label: string; text: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="caption" color="#C9D3EC">{label.toUpperCase()}</T>
      <T variant="heading" color="#fff" style={{ fontVariant: ['tabular-nums'] }}>{text}</T>
    </View>
  );
}

function StackBarDark({ assets, liabilities }: { assets: number; liabilities: number }) {
  const total = assets + liabilities;
  if (total <= 0) return null;
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`Assets ${money(assets)}, liabilities ${money(liabilities)}`}>
      <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.15)' }}>
        <View style={{ width: `${(assets / total) * 100}%`, backgroundColor: '#7FA4F5' }} />
        <View style={{ width: `${(liabilities / total) * 100}%`, backgroundColor: colors.orange }} />
      </View>
    </View>
  );
}
