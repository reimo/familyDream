import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { amortizationSchedule, creditPerks, loanPayment, type AmortizationRow } from '@familydream/finance';
import type { Loan } from '@familydream/schemas';
import { Button, Card, EmptyState, Field, LineChart, Pill, ProgressBar, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { CreditScoreView, ExplainerBoundary, MinPaymentTrap } from '@/features/explainers';
import { FeatureLocked } from '@/features/game/components';
import { errorMessage, featureOn, useBand, useGame, useViewing, walletOf } from '@/features/game/hooks';
import { AmountInput, ChartFallback, Columns, Page, QueryGate, SectionTitle, Takeaway } from '@/features/shared/layout';
import { Banner, ChipSelect } from '@/features/shared/controls';
import { fmt, parseDollars, pct, safe, say } from '@/features/shared/util';

const PAY_STATUS = {
  UPCOMING: { text: 'Upcoming', color: colors.muted },
  PAID_ON_TIME: { text: 'On time ✓', color: colors.green },
  PAID_LATE: { text: 'Late', color: colors.orange },
  MISSED: { text: 'Missed', color: colors.red },
} as const;

export default function BorrowScreen() {
  const { userId, readOnly } = useViewing();
  const q = useGame(userId);
  const band = useBand(q.data?.member);

  return (
    <QueryGate loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}>
      {() => {
        const o = q.data!;
        if (!featureOn(o.member, 'borrow')) return <FeatureLocked feature="The Family Bank" />;
        const hist = o.credit.history;
        const loans = o.loans.filter((l) => l.status !== 'REJECTED');
        const open = loans.filter((l) => l.status === 'ACTIVE' || l.status === 'REQUESTED');
        const closed = loans.filter((l) => l.status === 'PAID_OFF');
        const firstScore = hist[0]?.score ?? o.credit.score;
        return (
          <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
            <Columns>
              <Card style={{ gap: space.md }}>
                <SectionTitle emoji="⭐">Credit score</SectionTitle>
                <T variant="caption">{say(band, { young: 'Your score shows how well you pay back. Higher is better!', mid: 'Lenders use this number (300–850) to decide if they trust you to pay back.', teen: 'A 300–850 score lenders use to price loans. Better score → bigger limits, lower rates.' })}</T>
                <CreditScoreView credit={o.credit} band={band} />
              </Card>
              <View style={{ gap: space.lg }}>
                <Card style={{ gap: space.md }}>
                  <SectionTitle emoji="📊">Score history</SectionTitle>
                  {hist.length > 1 ? (
                    <LineChart
                      height={180}
                      formatY={(v) => String(Math.round(v))}
                      xLabels={hist.map((h) => `M${h.month}`)}
                      series={[{ label: 'Credit score', color: colors.purple, data: hist.map((h) => h.score) }]}
                      accessibilityLabel={`Credit score went from ${firstScore} to ${o.credit.score}`}
                    />
                  ) : (
                    <ChartFallback height={140} text="Your score history fills in month by month." />
                  )}
                  <Takeaway>
                    {o.credit.score > firstScore
                      ? `Your score is up ${o.credit.score - firstScore} points — on-time payments are paying off!`
                      : o.credit.score < firstScore
                        ? `Your score dropped ${firstScore - o.credit.score} points; paying every month on time brings it back up.`
                        : 'Your score holds steady; each on-time payment nudges it up over time.'}
                  </Takeaway>
                </Card>
                <Card style={{ gap: space.md }}>
                  <SectionTitle emoji="📄">My loans</SectionTitle>
                  {open.length === 0 && closed.length === 0 ? (
                    <EmptyState emoji="🏦" title="No loans yet" body={say(band, { young: 'You can borrow from the Family Bank, but you must pay it back with a little extra.', mid: 'Borrowing costs interest — check the preview before you ask.' })} />
                  ) : null}
                  {open.map((l) => <LoanCard key={l.id} loan={l} readOnly={readOnly} spend={walletOf(o, 'SPEND')} />)}
                  {closed.length ? <T variant="caption">🎉 Paid off: {closed.map((l) => l.purpose).join(', ')}</T> : null}
                </Card>
              </View>
            </Columns>

            <Columns>
              {!readOnly ? (
                <Card style={{ gap: space.md }}>
                  <SectionTitle emoji="✋">Ask for a loan</SectionTitle>
                  <LoanRequestForm
                    apr={o.member.settings?.loanApr ?? 0.1}
                    limit={o.member.settings?.loanLimitCents ?? 10000}
                    score={o.credit.score}
                    owed={open.reduce((s, l) => s + l.balanceCents, 0)}
                    band={band}
                  />
                </Card>
              ) : null}
              <Card style={{ gap: space.md }}>
                <SectionTitle emoji="🪤">The minimum payment trap</SectionTitle>
                <T>
                  {say(band, {
                    young: 'Credit cards let you pay a tiny bit each month. But the leftover keeps growing with interest!',
                    mid: 'Credit cards ask for a small "minimum payment". Paying only that keeps you in debt for years.',
                    teen: 'Minimum payments are a % of the balance, so they shrink as you pay — stretching the debt out and multiplying interest.',
                  })}
                </T>
                <ExplainerBoundary>
                  <MinPaymentTrap band={band} />
                </ExplainerBoundary>
              </Card>
            </Columns>
          </Page>
        );
      }}
    </QueryGate>
  );
}

function LoanCard({ loan, readOnly, spend }: { loan: Loan; readOnly: boolean; spend: number }) {
  const pay = useApiMutation('payLoan');
  const amount = Math.min(loan.monthlyPaymentCents, loan.balanceCents);
  const paidOff = loan.principalCents > 0 ? 1 - loan.balanceCents / loan.principalCents : 0;
  const requested = loan.status === 'REQUESTED';
  return (
    <View style={{ gap: space.sm, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading" style={{ flex: 1 }} numberOfLines={1}>{loan.purpose || 'Loan'}</T>
        <Pill text={requested ? 'Waiting for a grown-up' : 'Active'} color={requested ? colors.orange : colors.blue} />
      </Row>
      <T variant="caption">
        Borrowed {fmt(loan.principalCents)} at {pct(loan.apr)} for {loan.termMonths} months · {fmt(loan.monthlyPaymentCents)}/month
      </T>
      {!requested ? (
        <>
          <ProgressBar value={paidOff} color={colors.green} />
          <T variant="caption">Still owe {fmt(loan.balanceCents)} · {Math.round(paidOff * 100)}% paid back</T>
          <Row wrap gap={space.xs}>
            {loan.payments.map((p) => (
              <View key={p.dueMonth} accessible accessibilityLabel={`Month ${p.dueMonth}: ${fmt(p.amountDueCents)}, ${PAY_STATUS[p.status].text}`}>
                <Pill text={`M${p.dueMonth} ${fmt(p.amountDueCents, { compact: true })} · ${PAY_STATUS[p.status].text}`} color={PAY_STATUS[p.status].color} />
              </View>
            ))}
          </Row>
          {!readOnly && loan.balanceCents > 0 ? (
            <>
              <Button mood="play" title={`Pay ${fmt(amount)}`} icon="💸" onPress={() => pay.mutate({ params: { id: loan.id }, body: { amountCents: amount } })} loading={pay.isPending} disabled={spend < amount} />
              {spend < amount ? <T variant="caption" color={colors.orange}>You need {fmt(amount)} in Spend to make this payment.</T> : null}
              {pay.error ? <T variant="caption" color={colors.negative}>{errorMessage(pay.error)}</T> : null}
              {pay.isSuccess ? <T variant="caption" color={colors.green}>Payment made — nice! 🎉</T> : null}
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function LoanRequestForm({ apr: baseApr, limit: baseLimit, score, owed, band }: { apr: number; limit: number; score: number; owed: number; band: ReturnType<typeof useBand> }) {
  const [amount, setAmount] = useState('');
  const [term, setTerm] = useState(6);
  const [purpose, setPurpose] = useState('');
  const req = useApiMutation('requestLoan');
  const perks = safe(() => creditPerks(score), { limitMultiplier: 1, aprDiscount: 0, label: '' });
  const apr = Math.max(0, baseApr - perks.aprDiscount);
  const limit = Math.max(0, Math.round(baseLimit * perks.limitMultiplier) - owed);
  const cents = parseDollars(amount);

  const preview = useMemo(() => {
    if (!cents) return null;
    const rows = safe<AmortizationRow[]>(() => amortizationSchedule(cents, apr, term), []);
    const monthly = safe(() => loanPayment(cents, apr, term), rows[0]?.payment ?? 0);
    const interest = rows.reduce((s, r) => s + r.interest, 0);
    return { rows, monthly, interest };
  }, [cents, apr, term]);

  if (req.data) {
    const pending = req.data.status === 'REQUESTED';
    return (
      <Banner emoji={pending ? '📨' : '🎉'} color={pending ? colors.yellow : colors.green}
        title={pending ? 'Sent to a grown-up for approval' : 'Loan approved!'}
        body={pending ? 'The Family Bank will look at your request soon.' : `${fmt(req.data.principalCents)} is on its way to your Spend bucket.`}>
        <Button mood="play" kind="ghost" title="Ask for another" onPress={() => { req.reset(); setAmount(''); setPurpose(''); }} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
      </Banner>
    );
  }

  const valid = !!cents && cents <= limit && purpose.trim().length > 0;
  return (
    <View style={{ gap: space.md }}>
      <T variant="caption">You can borrow up to {fmt(limit)} at {pct(apr)} a year{perks.aprDiscount > 0 ? ` (your good score saves you ${pct(perks.aprDiscount)}!)` : ''}.</T>
      <AmountInput value={amount} onChange={setAmount} label="How much do you want to borrow?" quick={[1000, 2500, 5000].filter((x) => x <= limit)} />
      {cents && cents > limit ? <T variant="caption" color={colors.negative}>That's over your limit of {fmt(limit)}.</T> : null}
      <ChipSelect label="Pay it back over" value={term} onChange={setTerm} options={[3, 6, 12, 24].map((m) => ({ value: m, label: `${m} months` }))} />
      <Field label="What is it for?" value={purpose} onChangeText={setPurpose} placeholder="e.g. New bike" maxLength={60} />

      {preview ? (
        <View style={{ gap: space.sm, backgroundColor: colors.play.tint, borderRadius: 14, padding: space.md }}>
          <T variant="label" color={colors.purple}>Before you ask — here's the deal</T>
          <Row wrap gap={space.lg}>
            <View><T variant="caption">EACH MONTH</T><T variant="heading">{fmt(preview.monthly)}</T></View>
            <View><T variant="caption">TOTAL INTEREST</T><T variant="heading" color={colors.orange}>{fmt(preview.interest)}</T></View>
            <View><T variant="caption">TOTAL TO PAY BACK</T><T variant="heading">{fmt(cents! + preview.interest)}</T></View>
          </Row>
          {preview.rows.length ? (
            <View accessible accessibilityLabel={`Payment schedule: ${term} payments of about ${fmt(preview.monthly)}`}>
              <Row style={{ paddingVertical: 4 }}>
                {['Month', 'Pay', 'Interest', 'Left'].map((h) => <T key={h} variant="caption" style={{ flex: 1 }}>{h.toUpperCase()}</T>)}
              </Row>
              {preview.rows.slice(0, 12).map((r) => (
                <Row key={r.month} style={{ paddingVertical: 3, borderTopWidth: 1, borderTopColor: `${colors.purple}22` }}>
                  {[String(r.month), fmt(r.payment), fmt(r.interest), fmt(r.balance)].map((c, i) => (
                    <T key={i} variant="caption" color={colors.ink} style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{c}</T>
                  ))}
                </Row>
              ))}
              {preview.rows.length > 12 ? <T variant="caption">…and {preview.rows.length - 12} more months</T> : null}
            </View>
          ) : <ChartFallback height={80} text="Schedule preview is warming up." />}
          <Takeaway>
            {say(band, {
              young: `You get ${fmt(cents!)} now but pay back ${fmt(cents! + preview.interest)} — the extra ${fmt(preview.interest)} is the cost of borrowing.`,
              mid: `Borrowing ${fmt(cents!)} costs you ${fmt(preview.interest)} in interest; a shorter term costs less.`,
              teen: `Interest adds ${fmt(preview.interest)} (${Math.round((preview.interest / cents!) * 100)}% of what you borrow); shorter terms and better scores cut that.`,
            })}
          </Takeaway>
        </View>
      ) : null}

      {req.error ? <T color={colors.negative}>{errorMessage(req.error)}</T> : null}
      <Button mood="play" title="Ask the Family Bank" icon="✋" disabled={!valid} loading={req.isPending}
        onPress={() => cents && req.mutate({ body: { principalCents: cents, termMonths: term, purpose: purpose.trim() } })} />
    </View>
  );
}
