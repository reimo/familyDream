import { useState } from 'react';
import { View } from 'react-native';
import { KID_SPEND_CATEGORIES, type BudgetPlan } from '@familydream/schemas';
import { BarChart, Button, Card, Row, T, colors, space, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { Budget503020, ExplainerBoundary } from '@/features/explainers';
import { FeatureLocked } from '@/features/game/components';
import { errorMessage, featureOn, useBand, useGame, useViewing } from '@/features/game/hooks';
import { Columns, Page, QueryGate, SectionTitle, Takeaway } from '@/features/shared/layout';
import { PlayStepper } from '@/features/shared/controls';
import { fmt, say } from '@/features/shared/util';

const EMOJI: Record<string, string> = { Toys: '🧸', Games: '🎮', Snacks: '🍿', Books: '📚', Clothes: '👕', Outings: '🎡', Gifts: '🎁', Store: '🏪', Other: '✨', Save: '🐷', Give: '💝' };
const step = (v: number, d: 1 | -1) => scaled((d === 1 ? v : v - 1) < scaled(2000) ? 100 : 500);

export default function BudgetScreen() {
  const { userId, readOnly } = useViewing();
  const q = useGame(userId);
  const b = useApiQuery('getBudget', userId ? { query: { userId } } : {});
  const band = useBand(q.data?.member);

  return (
    <QueryGate loading={q.isLoading || b.isLoading} error={q.error ?? b.error} onRetry={() => { q.refetch(); b.refetch(); }}>
      {() => {
        const o = q.data!;
        if (!featureOn(o.member, 'budget')) return <FeatureLocked feature="Budgeting" />;
        const cats: string[] = [...KID_SPEND_CATEGORIES, ...(o.member.role === 'CHILD' ? ['Store'] : []), ...(featureOn(o.member, 'save') ? ['Save'] : []), ...(featureOn(o.member, 'give') ? ['Give'] : [])];
        const income = o.member.settings?.allowanceCents ?? 0;
        return (
          <BudgetBody
            key={b.data!.plan.gameMonth}
            plan={b.data!.plan}
            actual={b.data!.actual}
            cats={cats}
            income={income}
            band={band}
            readOnly={readOnly}
            onRefresh={() => { q.refetch(); b.refetch(); }}
          />
        );
      }}
    </QueryGate>
  );
}

function BudgetBody({ plan, actual, cats, income, band, readOnly, onRefresh }: {
  plan: BudgetPlan; actual: { category: string; amount: number }[]; cats: string[]; income: number;
  band: ReturnType<typeof useBand>; readOnly: boolean; onRefresh: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, number>>(() => Object.fromEntries(cats.map((c) => [c, plan.items.find((i) => i.category === c)?.plannedCents ?? 0])));
  const put = useApiMutation('putBudget');
  const [sure, setSure] = useState(false);
  const total = Object.values(draft).reduce((s, v) => s + v, 0);
  const dirty = cats.some((c) => (plan.items.find((i) => i.category === c)?.plannedCents ?? 0) !== draft[c]);
  const actualOf = (c: string) => Math.abs(actual.find((a) => a.category === c)?.amount ?? 0);
  const rows = cats.filter((c) => draft[c]! > 0 || actualOf(c) > 0);
  const over = rows.filter((c) => actualOf(c) > draft[c]!);
  const spentTotal = rows.reduce((s, c) => s + actualOf(c), 0);

  return (
    <Page onRefresh={onRefresh}>
      <Card tint={`${colors.teal}14`} style={{ gap: space.sm }}>
        <T variant="title">Month {plan.gameMonth} plan</T>
        <Row wrap gap={space.xl}>
          <View><T variant="caption">PLANNED</T><T variant="heading">{fmt(total)}</T></View>
          <View><T variant="caption">USED SO FAR</T><T variant="heading">{fmt(spentTotal)}</T></View>
          {income ? <View><T variant="caption">ALLOWANCE / MONTH</T><T variant="heading">{fmt(income)}</T></View> : null}
        </Row>
        {income && total > income ? <T variant="caption" color={colors.orange}>Your plan is {fmt(total - income)} more than your allowance.</T> : null}
      </Card>

      <Columns>
        <Card style={{ gap: space.md }}>
          <SectionTitle emoji="✏️">{readOnly ? 'The plan' : 'Plan this month'}</SectionTitle>
          <T variant="caption">{say(band, { young: 'Decide how much goes to each thing before you spend.', mid: 'Give all your money a job before the month starts.', teen: 'Allocate before you spend — then compare with what actually happened.' })}</T>
          {cats.map((c) => (
            readOnly ? (
              <Row key={c} style={{ justifyContent: 'space-between' }}><T>{EMOJI[c]} {c}</T><T variant="label">{fmt(draft[c]!)}</T></Row>
            ) : (
              <PlayStepper key={c} label={`${EMOJI[c] ?? ''} ${c}`} value={draft[c]!} onChange={(v) => { setSure(false); setDraft((d) => ({ ...d, [c]: v })); }} min={0} max={scaled(1000000)} step={step} format={(v) => fmt(v)} />
            )
          ))}
          {!readOnly ? (
            <>
              {put.error ? <T color={colors.negative}>{errorMessage(put.error)}</T> : null}
              {put.isSuccess && !dirty ? <T color={colors.green}>Saved! ✅</T> : null}
              {sure && income && total > income ? (
                <T color={colors.orange}>Your plan uses {fmt(total)}, but only {fmt(income)} comes in each month. That can work if you've saved some up or will earn more. Tap again to keep it.</T>
              ) : null}
              <Button mood="play" title={sure ? 'Yes, save my plan' : 'Save my plan'} icon="💾" disabled={!dirty} loading={put.isPending}
                onPress={() => income && total > income && !sure ? setSure(true) : put.mutate({ body: { items: cats.map((c) => ({ category: c, plannedCents: draft[c]! })) } })} />
            </>
          ) : null}
        </Card>

        <Card style={{ gap: space.md }}>
          <SectionTitle emoji="📊">Plan vs actual</SectionTitle>
          {rows.length ? (
            <BarChart
              orientation="horizontal"
              data={rows.map((c) => ({ label: `${EMOJI[c] ?? ''} ${c}`, value: actualOf(c), compare: draft[c]!, color: actualOf(c) > draft[c]! ? colors.red : colors.teal }))}
              formatY={(v) => fmt(v, { compact: true })}
              valueLabel="Actually used"
              compareLabel="Planned"
              accessibilityLabel={`Plan vs actual for ${rows.length} categories`}
            />
          ) : <T variant="caption">Add some amounts to your plan to see the chart.</T>}
          <Takeaway>
            {over.length
              ? `You went over in ${over.join(', ')} — next month, plan a bit more there or spend a bit less.`
              : rows.length ? 'Everything is within plan so far — great job sticking to it!' : 'A plan is a guess; the chart shows how close your guess was.'}
          </Takeaway>
        </Card>
      </Columns>

      <Card style={{ gap: space.md }}>
        <SectionTitle emoji="🥧">The 50/30/20 rule</SectionTitle>
        <ExplainerBoundary>
          <Budget503020 band={band} income={income || scaled(2000)} />
        </ExplainerBoundary>
      </Card>
    </Page>
  );
}
