import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { FinancialAccount } from '@familydream/schemas';
import { debtPayoffPlan, fixedPaymentPayoff, minimumPaymentPayoff, type DebtInput, type DebtPlanResult, type PayoffResult } from '@familydream/finance';
import { Button, Card, ChipGroup, Divider, EmptyState, LineChart, Pill, Row, Stat, Stepper, T, ToggleRow, colors, space, formatShort, scaled } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { ErrorCard, Grid, LoadingCards, Page, SectionHeader, Split } from '@/components/shell/Page';
import { AccountRow } from '@/components/real/rows';
import { isLiability, money, pct } from '@/components/real/format';
import { alignSeries, durationText } from '@/components/real/charts';

const MIN_PCT = 0.03; // typical card minimum: ~3% of balance…
const MIN_FLOOR = 2500; // US cents // …or $25, whichever is more
const MAX_MONTHS = 600;

function safe<T>(fn: () => T): T | null {
  try { return fn(); } catch { return null; }
}

/** a debt's minimum payment: stored value, else the card-style rule */
const minFor = (a: FinancialAccount) => a.minPaymentCents ?? Math.max(scaled(MIN_FLOOR), Math.round(a.balanceCents * MIN_PCT));

export default function DebtsScreen() {
  const q = useApiQuery('listAccounts');
  const [extra, setExtra] = useState(() => scaled(10000));
  const [includeMortgage, setIncludeMortgage] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const allDebts = useMemo(() => (q.data ?? []).filter((a) => isLiability(a.type) && a.balanceCents > 0), [q.data]);
  const hasMortgage = allDebts.some((a) => a.type === 'MORTGAGE');
  const debts = useMemo(() => allDebts.filter((a) => includeMortgage || a.type !== 'MORTGAGE'), [allDebts, includeMortgage]);

  const plans = useMemo(() => {
    const input: DebtInput[] = debts.map((a) => ({ id: a.id, name: a.name, balance: a.balanceCents, annualRate: a.apr ?? 0, minPayment: minFor(a) }));
    if (!input.length) return null;
    return {
      avalanche: safe(() => debtPayoffPlan(input, extra, 'avalanche', MAX_MONTHS)),
      snowball: safe(() => debtPayoffPlan(input, extra, 'snowball', MAX_MONTHS)),
      baseline: safe(() => debtPayoffPlan(input, 0, 'avalanche', MAX_MONTHS)),
    };
  }, [debts, extra]);

  // the "minimum payment trap" demo uses one revolving debt (cards first)
  const trapCandidates = debts.filter((a) => a.type !== 'MORTGAGE');
  const focus = trapCandidates.find((a) => a.id === focusId) ?? trapCandidates.find((a) => a.type === 'CREDIT_CARD') ?? trapCandidates[0];
  const trap = useMemo(() => {
    if (!focus) return null;
    const apr = focus.apr ?? 0;
    const fixed = minFor(focus) + extra;
    return {
      fixed,
      minOnly: safe(() => minimumPaymentPayoff(focus.balanceCents, apr, MIN_PCT, scaled(MIN_FLOOR), MAX_MONTHS)),
      fixedPlan: safe(() => fixedPaymentPayoff(focus.balanceCents, apr, fixed, MAX_MONTHS)),
    };
  }, [focus, extra]);

  const totalOwed = debts.reduce((s, a) => s + a.balanceCents, 0);
  const totalMin = debts.reduce((s, a) => s + minFor(a), 0);
  const weightedApr = totalOwed ? debts.reduce((s, a) => s + (a.apr ?? 0) * a.balanceCents, 0) / totalOwed : 0;

  return (
    <Page
      title="Debts & payoff planner"
      subtitle="See how an extra payment each month changes your debt-free date."
      back="/real"
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      {q.error && !q.data ? <ErrorCard error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.isPending ? <LoadingCards /> : null}
      {q.data && allDebts.length === 0 ? (
        <Card>
          <EmptyState emoji="🎉" title="No debts tracked" body="Add a credit card or loan under Accounts to plan its payoff." />
          <Button title="Add an account" kind="secondary" onPress={() => router.push('/real/accounts/new')} />
        </Card>
      ) : null}

      {q.data && allDebts.length > 0 ? (
        <>
          <Grid columns={3} dense>
            <Card><Stat label="Total owed" cents={totalOwed} sub={`${debts.length} debt${debts.length === 1 ? '' : 's'}`} /></Card>
            <Card><Stat label="Minimum payments" cents={totalMin} sub="per month" /></Card>
            <Card style={{ gap: 2 }}>
              <T variant="caption">AVERAGE APR</T>
              <T variant="title">{pct(weightedApr, 1)}</T>
              <T variant="caption">weighted by balance</T>
            </Card>
          </Grid>

          <Split
            weights={[2, 3]}
            left={
              <>
                <Card style={{ gap: space.md }}>
                  <SectionHeader title="Extra per month" />
                  <Stepper label="Extra payment per month" value={extra} onChange={setExtra} step={scaled(2500)} min={0} max={scaled(500000)} format={formatShort} />
                  <ChipGroup
                    value={String(extra)}
                    onChange={(v) => setExtra(Number(v))}
                    options={[0, 5000, 10000, 25000, 50000].map(scaled).map((c) => ({ value: String(c), label: c ? `+${formatShort(c)}` : 'None' }))}
                  />
                  <T variant="caption">On top of {money(totalMin)} in minimums. Freed-up minimums roll into the next debt.</T>
                  {hasMortgage ? (
                    <ToggleRow label="Include mortgage" description="Mortgages take decades; leave off to focus on cards and loans." value={includeMortgage} onChange={setIncludeMortgage} />
                  ) : null}
                </Card>
                <Card>
                  <SectionHeader title="Your debts" />
                  {debts.map((a, i) => (
                    <View key={a.id}>
                      {i ? <Divider inset={52} /> : null}
                      <AccountRow account={a} onPress={() => router.push({ pathname: '/real/accounts/[id]', params: { id: a.id } })} />
                    </View>
                  ))}
                </Card>
              </>
            }
            right={plans ? <StrategyCompare plans={plans} /> : <Card><T>Nothing to plan.</T></Card>}
          />

          {focus && trap ? (
            <Card style={{ gap: space.md }}>
              <SectionHeader title="The minimum-payment trap" />
              <T>Paying only the minimum ({pct(MIN_PCT, 0)} of the balance, at least {money(MIN_FLOOR)}) shrinks the payment as the balance shrinks — so it takes far longer. Compare with a fixed {money(trap.fixed)} a month.</T>
              {trapCandidates.length > 1 ? (
                <ChipGroup label="Debt" value={focus.id} onChange={setFocusId} options={trapCandidates.map((a) => ({ value: a.id, label: a.name }))} />
              ) : null}
              <TrapView balance={focus.balanceCents} minOnly={trap.minOnly} fixedPlan={trap.fixedPlan} fixed={trap.fixed} />
            </Card>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}

function StrategyCompare({ plans }: { plans: { avalanche: DebtPlanResult | null; snowball: DebtPlanResult | null; baseline: DebtPlanResult | null } }) {
  const { avalanche: av, snowball: sb, baseline } = plans;
  if (!av || !sb) return <Card><T>The payoff calculator isn't available right now.</T></Card>;
  const aligned = alignSeries([av.timeline, sb.timeline, ...(baseline ? [baseline.timeline] : [])]);
  const better = av.totalInterest <= sb.totalInterest ? 'avalanche' : 'snowball';
  const saved = baseline && !baseline.neverPaysOff ? baseline.totalInterest - av.totalInterest : null;
  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="Avalanche vs snowball" />
      <Grid columns={2} gap={space.md}>
        <PlanBox title="🏔️ Avalanche" blurb="Highest interest rate first" plan={av} best={better === 'avalanche'} />
        <PlanBox title="⛄ Snowball" blurb="Smallest balance first" plan={sb} best={better === 'snowball'} />
      </Grid>
      <LineChart
        height={200}
        series={[
          { label: 'Avalanche', color: colors.real.accent, data: aligned.data[0]!, fill: true },
          { label: 'Snowball', color: colors.teal, data: aligned.data[1]!, dashed: true },
          ...(baseline ? [{ label: 'Minimums only', color: colors.muted, data: aligned.data[2]!, dashed: true }] : []),
        ]}
        xLabels={aligned.xLabels}
        accessibilityLabel="Total debt remaining over time for each strategy"
      />
      {saved != null && saved > 0 ? (
        <T variant="label" color={colors.positive}>Your extra payment saves {money(saved)} in interest vs. paying only minimums ({durationText(baseline!.months)}).</T>
      ) : null}
    </Card>
  );
}

function PlanBox({ title, blurb, plan, best }: { title: string; blurb: string; plan: DebtPlanResult; best: boolean }) {
  return (
    <View style={{ gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: best ? colors.real.tint : colors.bg, borderWidth: best ? 1 : 0, borderColor: colors.real.accent }}>
      <Row style={{ justifyContent: 'space-between' }} wrap>
        <T variant="label" color={colors.ink}>{title}</T>
        {best ? <Pill text="Saves most" color={colors.real.accent} /> : null}
      </Row>
      <T variant="caption">{blurb}</T>
      {plan.neverPaysOff ? (
        <T color={colors.negative} variant="label">Payments don't cover the interest — add more per month.</T>
      ) : (
        <>
          <T variant="heading">Debt-free in {durationText(plan.months)}</T>
          <T variant="caption">Total interest {money(plan.totalInterest)}</T>
          <View style={{ gap: 2 }}>
            {plan.payoffOrder.map((p, i) => (
              <T key={p.id} variant="caption">{i + 1}. {p.name} — {p.paidOffMonth ? durationText(p.paidOffMonth) : 'done'}</T>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function TrapView({ balance, minOnly, fixedPlan, fixed }: { balance: number; minOnly: PayoffResult | null; fixedPlan: PayoffResult | null; fixed: number }) {
  if (!minOnly || !fixedPlan) return <T>The payoff calculator isn't available right now.</T>;
  const series = (r: PayoffResult) => [balance, ...r.schedule.map((s) => s.balance)];
  const aligned = alignSeries([series(minOnly), series(fixedPlan)]);
  return (
    <View style={{ gap: space.md }}>
      <Grid columns={2} gap={space.md}>
        <Outcome label="Minimum payments only" r={minOnly} color={colors.orange} />
        <Outcome label={`Fixed ${money(fixed)}/month`} r={fixedPlan} color={colors.real.accent} />
      </Grid>
      <LineChart
        height={200}
        series={[
          { label: 'Minimum only', color: colors.orange, data: aligned.data[0]! },
          { label: `Fixed ${money(fixed)}`, color: colors.real.accent, data: aligned.data[1]!, fill: true },
        ]}
        xLabels={aligned.xLabels}
        accessibilityLabel="Balance over time: minimum payments versus a fixed payment"
      />
      {!minOnly.neverPaysOff && !fixedPlan.neverPaysOff && minOnly.totalInterest > fixedPlan.totalInterest ? (
        <T variant="label" color={colors.positive}>
          Paying {money(fixed)} a month saves {money(minOnly.totalInterest - fixedPlan.totalInterest)} and {durationText(minOnly.months - fixedPlan.months)}.
        </T>
      ) : null}
    </View>
  );
}

function Outcome({ label, r, color }: { label: string; r: PayoffResult; color: string }) {
  return (
    <View style={{ gap: 2, padding: space.md, borderRadius: 12, backgroundColor: colors.bg, borderLeftWidth: 4, borderLeftColor: color }}>
      <T variant="label" color={colors.ink}>{label}</T>
      {r.neverPaysOff ? <T color={colors.negative}>Still not paid off after 50 years</T> : (
        <>
          <T variant="heading">{durationText(r.months)}</T>
          <T variant="caption">Interest {money(r.totalInterest)} · Total paid {money(r.totalPaid)}</T>
        </>
      )}
    </View>
  );
}
