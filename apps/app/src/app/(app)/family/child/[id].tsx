import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feature, SAVINGS_PRESETS, overCapApr, type ChildSettings, type Member } from '@familydream/schemas';
import { Avatar, Button, Card, ChipGroup, Divider, EmptyState, Field, Pill, Row, Stepper, T, ToggleRow, colors, space, inUnit, withSymbol, example, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, FormError, Grid, LoadingCards, Page, SectionHeader } from '@/components/shell/Page';
import { KidLinks } from '@/components/real/KidLinks';
import { EditMemberCard, RemoveMemberCard } from '@/components/onboarding/ManageMember';
import { centsToInput, money, parseDollarsToCents, parsePercent, pct, rateToInput } from '@/components/real/format';
import { nextInterest, periodName } from '@/components/real/savings';
import { useAuth } from '@/lib/auth';

const FEATURE_META: Record<Feature, { label: string; emoji: string; blurb: string }> = {
  save: { label: 'Save', emoji: '🐖', blurb: 'Savings bucket that earns interest' },
  borrow: { label: 'Borrow', emoji: '🏦', blurb: 'Family Bank loans and credit score' },
  invest: { label: 'Invest', emoji: '📈', blurb: 'Play funds with risk and returns' },
  budget: { label: 'Budget', emoji: '🗂️', blurb: 'Monthly spending plan' },
  chores: { label: 'Chores', emoji: '🧹', blurb: 'Earn by doing chores' },
  learn: { label: 'Learn', emoji: '📚', blurb: 'Lessons, quizzes and XP' },
  give: { label: 'Give', emoji: '💝', blurb: 'Giving bucket for charity and gifts' },
};

export default function ChildControls() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fam = useApiQuery('family');
  const member = fam.data?.members.find((m) => m.id === id);

  if (fam.error && !fam.data) return <Page title="Kid controls" back="/family"><ErrorCard error={fam.error} onRetry={() => fam.refetch()} /></Page>;
  if (!fam.data) return <Page title="Kid controls" back="/family"><LoadingCards count={2} /></Page>;
  if (!member || member.role !== 'CHILD' || !member.settings) {
    return <Page title="Kid controls" back="/family"><Card><EmptyState emoji="🔍" title="We couldn't find that kid" /></Card></Page>;
  }
  return <ControlsForm key={member.id} member={member} settings={member.settings} />;
}

function ControlsForm({ member, settings }: { member: Member; settings: ChildSettings }) {
  const period = periodName(useAuth().family?.gameClockMode);
  const save = useApiMutation('updateChildSettings', { invalidate: ['family', 'gameOverview'] });
  const [features, setFeatures] = useState<Feature[]>(settings.visibleFeatures);
  const [allowance, setAllowance] = useState(centsToInput(settings.allowanceCents));
  const [savePct, setSavePct] = useState(Math.round(settings.allowanceSavePercent * 100));
  const [apr, setApr] = useState(rateToInput(settings.savingsApr));
  const [capped, setCapped] = useState(settings.savingsCapCents != null);
  const [cap, setCap] = useState(centsToInput(settings.savingsCapCents ?? scaled(500_00)));
  const [loanLimit, setLoanLimit] = useState(centsToInput(settings.loanLimitCents));
  const [loanApr, setLoanApr] = useState(rateToInput(settings.loanApr));
  const [spendRule, setSpendRule] = useState(settings.approvalRules.spendOverCents != null);
  const [spendOver, setSpendOver] = useState(centsToInput(settings.approvalRules.spendOverCents ?? scaled(2000)));
  const [rules, setRules] = useState({ loans: settings.approvalRules.loans, investments: settings.approvalRules.investments, withdrawals: settings.approvalRules.withdrawals });
  const [autopay, setAutopay] = useState(settings.autopay);
  const [cashOut, setCashOut] = useState(settings.cashOut);
  const [matchPct, setMatchPct] = useState(Math.round(settings.matchPercent * 100));
  const [matchCap, setMatchCap] = useState(centsToInput(settings.matchCapCents || scaled(500)));
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (saved) { const t = setTimeout(() => setSaved(false), 2500); return () => clearTimeout(t); } }, [saved]);

  const allowanceCents = parseDollarsToCents(allowance);
  const aprVal = parsePercent(apr);
  const capCents = capped ? parseDollarsToCents(cap) : null;
  const loanLimitCents = parseDollarsToCents(loanLimit);
  const loanAprVal = parsePercent(loanApr);
  const spendOverCents = spendRule ? parseDollarsToCents(spendOver) : null;
  const matchCapCents = parseDollarsToCents(matchCap);
  const errs = {
    matchCap: matchPct > 0 && !matchCapCents ? `Enter an amount like ${example(500)}` : null,
    allowance: allowanceCents == null ? `Enter an amount like ${example(1000)}` : null,
    apr: aprVal == null ? 'Enter a rate from 0 to 100' : null,
    cap: capped && !capCents ? `Enter an amount like ${example(50000)}` : null,
    loanLimit: loanLimitCents == null ? `Enter an amount like ${example(5000)}` : null,
    loanApr: loanAprVal == null ? 'Enter a rate from 0 to 100' : null,
    spendOver: spendRule && spendOverCents == null ? `Enter an amount like ${example(2000)}` : null,
  };
  const valid = !Object.values(errs).some(Boolean);

  const toggleFeature = (f: Feature, on: boolean) => setFeatures((cur) => (on ? [...new Set([...cur, f])] : cur.filter((x) => x !== f)));

  const submit = () => {
    if (!valid || allowanceCents == null || aprVal == null || loanLimitCents == null || loanAprVal == null) return;
    save.mutate(
      {
        params: { id: member.id },
        body: {
          visibleFeatures: Feature.options.filter((f) => features.includes(f)),
          allowanceCents,
          allowanceSavePercent: savePct / 100,
          savingsApr: aprVal,
          savingsCapCents: capCents,
          loanLimitCents,
          loanApr: loanAprVal,
          autopay,
          cashOut,
          matchPercent: matchPct / 100,
          ...(matchCapCents != null ? { matchCapCents } : {}),
          approvalRules: { spendOverCents: spendRule ? spendOverCents : null, ...rules },
        },
      },
      { onSuccess: () => setSaved(true) },
    );
  };

  const saveBar = (
    <View style={{ gap: space.sm }}>
      <FormError error={save.error} />
      {!valid ? <T variant="caption" color={colors.negative}>Fix the highlighted fields to save.</T> : null}
      <Row wrap>
        <Button title={saved ? 'Saved ✓' : 'Save changes'} onPress={submit} loading={save.isPending} disabled={!valid} style={{ flexGrow: 1 }} />
      </Row>
    </View>
  );

  return (
    <Page
      eyebrow="Kid controls"
      title={member.displayName}
      back="/family"
      actions={<Avatar emoji={member.avatar} size={48} bg={colors.play.tint} />}
    >
      <KidLinks id={member.id} name={member.displayName} inset={0} />
      <Grid columns={2}>
        <Card style={{ gap: space.xs }}>
          <SectionHeader title="What they can see" />
          <T variant="caption">Hide features that aren't right for their age yet.</T>
          {Feature.options.map((f) => (
            <ToggleRow
              key={f}
              label={`${FEATURE_META[f].emoji}  ${FEATURE_META[f].label}`}
              description={FEATURE_META[f].blurb}
              value={features.includes(f)}
              onChange={(on) => toggleFeature(f, on)}
            />
          ))}
        </Card>

        <View style={{ gap: space.lg }}>
          <Card style={{ gap: space.md }}>
            <SectionHeader title="Allowance" />
            <Field label={withSymbol('Allowance per game month')} value={allowance} onChangeText={setAllowance} keyboardType="decimal-pad" error={errs.allowance} accessibilityLabel={inUnit('Allowance per game month')} />
            <T variant="label">Auto-save portion</T>
            <Stepper label="Percent of allowance auto-saved" value={savePct} onChange={setSavePct} step={5} min={0} max={100} format={(v) => `${v}%`} />
            <T variant="caption">{savePct}% goes straight to Save, {100 - savePct}% to Spend.</T>
          </Card>
          <Card style={{ gap: space.md }}>
            <SectionHeader title="Family Bank" />
            <ChipGroup
              label="Savings interest"
              value={SAVINGS_PRESETS.find((p) => p.apr === aprVal && (p.capCents == null ? null : scaled(p.capCents)) === capCents)?.id ?? null}
              onChange={(id) => {
                const p = SAVINGS_PRESETS.find((x) => x.id === id)!;
                setApr(rateToInput(p.apr));
                setCapped(p.capCents != null);
                if (p.capCents != null) setCap(centsToInput(scaled(p.capCents)));
              }}
              options={SAVINGS_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
            />
            <Field label="Savings interest (APR %)" value={apr} onChangeText={setApr} keyboardType="decimal-pad" error={errs.apr} accessibilityLabel="Savings interest rate percent" />
            <ToggleRow label="Limit the high rate" description="Only the first part of their savings earns it, so it can't get expensive" value={capped} onChange={setCapped} />
            {capped ? <Field label={withSymbol('Rate applies to the first')} value={cap} onChangeText={setCap} keyboardType="decimal-pad" error={errs.cap} accessibilityLabel={inUnit('Savings amount that earns the full rate')} /> : null}
            {aprVal != null && !errs.cap ? (
              <T variant="caption">
                {money(scaled(2000))} saved earns {money(nextInterest(scaled(2000), aprVal, capCents))} every {period}.
                {capCents ? ` The first ${money(capCents)} earns ${money(nextInterest(capCents, aprVal, capCents))} at most; anything above it earns ${pct(overCapApr(aprVal))} a year.` : ''}
              </T>
            ) : null}
            <Field label={withSymbol('Loan limit')} value={loanLimit} onChangeText={setLoanLimit} keyboardType="decimal-pad" error={errs.loanLimit} accessibilityLabel={inUnit('Loan limit')} />
            <Field label="Loan interest (APR %)" value={loanApr} onChangeText={setLoanApr} keyboardType="decimal-pad" error={errs.loanApr} accessibilityLabel="Loan interest rate percent" />
            <ToggleRow label="Pay loans automatically" description="Takes the payment from Spend each month. Turn off so they learn to remember it themselves" value={autopay} onChange={setAutopay} />
          </Card>
          <Card style={{ gap: space.md }}>
            <SectionHeader title="Real rewards" />
            <T variant="label">Family match</T>
            <Stepper label="Percent added to money moved into Save" value={matchPct} onChange={setMatchPct} step={25} min={0} max={100} format={(v) => (v ? `${v}%` : 'Off')} />
            <T variant="caption">{matchPct ? `For every ${money(scaled(100))} moved into Save, the family adds ${money(scaled(matchPct))}. Taking it out again lowers the match.` : 'Add a bonus when they choose to save, like an employer match.'}</T>
            {matchPct ? <Field label={withSymbol("Most you'll add per game month")} value={matchCap} onChangeText={setMatchCap} keyboardType="decimal-pad" error={errs.matchCap} accessibilityLabel={inUnit('Match limit per game month')} /> : null}
            <ToggleRow label="Cash out" description="They can ask to swap play money for real cash. You always approve, then hand it over" value={cashOut} onChange={setCashOut} />
          </Card>
        </View>
      </Grid>

      <Card style={{ gap: space.xs }}>
        <SectionHeader title="Needs my approval" action={<Pill text="Parent OK" color={colors.real.accent} />} />
        <ToggleRow label="Big spends" description="Spending above an amount you choose" value={spendRule} onChange={setSpendRule} />
        {spendRule ? (
          <View style={{ paddingBottom: space.sm }}>
            <Field label={withSymbol('Ask me when spending more than')} value={spendOver} onChangeText={setSpendOver} keyboardType="decimal-pad" error={errs.spendOver} accessibilityLabel={inUnit('Spending approval threshold')} />
          </View>
        ) : null}
        <ToggleRow label="All loans" description="Family Bank loan requests" value={rules.loans} onChange={(v) => setRules((r) => ({ ...r, loans: v }))} />
        <ToggleRow label="Investments" description="Buying or selling play funds" value={rules.investments} onChange={(v) => setRules((r) => ({ ...r, investments: v }))} />
        <ToggleRow label="Savings withdrawals" description="Moving money out of Save" value={rules.withdrawals} onChange={(v) => setRules((r) => ({ ...r, withdrawals: v }))} />
      </Card>

      {saveBar}

      <Grid columns={2}>
        <EditMemberCard key={`edit-${member.id}`} member={member} />
        <View style={{ gap: space.lg }}>
          <ChangePinCard member={member} />
          <RemoveMemberCard member={member} onRemoved={() => router.replace('/family')} />
        </View>
      </Grid>
    </Page>
  );
}

function ChangePinCard({ member }: { member: Member }) {
  const setPin = useApiMutation('setChildPin', { invalidate: [] });
  const unlock = useApiMutation('unlockChild', { invalidate: [] });
  const [pin, setPinValue] = useState('');
  const [done, setDone] = useState(false);
  const valid = /^\d{4}$/.test(pin);
  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="Sign-in PIN" />
      <T>Forgot their PIN? Set a new 4-digit one for {member.displayName}.</T>
      <Row style={{ alignItems: 'flex-end' }} wrap>
        <View style={{ width: 160 }}>
          <Field label="New PIN" value={pin} onChangeText={(v) => { setDone(false); setPinValue(v.replace(/\D/g, '').slice(0, 4)); }} keyboardType="number-pad" secureTextEntry placeholder="••••" maxLength={4} accessibilityLabel={`New PIN for ${member.displayName}`} />
        </View>
        <Button
          title="Change PIN"
          kind="secondary"
          disabled={!valid}
          loading={setPin.isPending}
          onPress={() => setPin.mutate({ params: { id: member.id }, body: { pin } }, { onSuccess: () => { setPinValue(''); setDone(true); } })}
        />
      </Row>
      {done ? <T variant="caption" color={colors.positive}>✅ PIN updated. Tell {member.displayName} the new one.</T> : null}
      <Divider />
      <T>Locked out after too many wrong tries? Let them try again straight away.</T>
      <Row wrap>
        <Button title={unlock.isSuccess ? 'Unlocked ✓' : 'Unlock PIN sign-in'} kind="secondary" loading={unlock.isPending} onPress={() => unlock.mutate({ params: { id: member.id } })} />
      </Row>
      <FormError error={setPin.error ?? unlock.error} />
    </Card>
  );
}
