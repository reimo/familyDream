import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { FinancialAccount, SavingsGoal, Transaction } from '@familydream/schemas';
import { ListRow, Money, Pill, ProgressBar, T, colors, font, radius, space } from '@familydream/ui';
import { ACCOUNT_META, CATEGORY_EMOJI, isLiability, money, pct, shortDate } from './format';

export function IconBubble({ emoji, color, size = 40 }: { emoji: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: `${color}1F`, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

export function AccountRow({ account, onPress }: { account: FinancialAccount; onPress?: () => void }) {
  const meta = ACCOUNT_META[account.type];
  const liab = isLiability(account.type);
  const sub = [meta.label, account.institution, account.apr != null ? `${pct(account.apr)} APR` : null].filter(Boolean).join(' · ');
  return (
    <ListRow
      onPress={onPress}
      accessibilityLabel={`${account.name}, ${liab ? 'owed' : 'balance'} ${money(account.balanceCents)}`}
      leading={<IconBubble emoji={meta.emoji} color={meta.color} />}
      trailing={
        <View style={{ alignItems: 'flex-end' }}>
          <Money cents={liab ? -account.balanceCents : account.balanceCents} variant="label" style={{ color: liab ? colors.negative : colors.ink, fontSize: font.size.md }} />
          {account.source === 'LINKED' ? <T variant="caption">Linked</T> : null}
        </View>
      }
    >
      <Text numberOfLines={1} style={{ fontSize: font.size.md, fontWeight: font.weight.semibold, color: colors.ink }}>{account.name}</Text>
      <T variant="caption" numberOfLines={1}>{sub}</T>
    </ListRow>
  );
}

export function TxnRow({ txn, accountName, partnerName, onDelete, onPress }: { txn: Transaction; accountName?: string; /** the other account of a linked transfer */ partnerName?: string; onDelete?: () => void; onPress?: () => void }) {
  const partner = txn.transferId ? `${txn.amountCents < 0 ? '→' : '←'} ${partnerName ?? 'own account'}` : null;
  const sub = [shortDate(txn.date), txn.category, accountName, partner].filter(Boolean).join(' · ');
  const row = (
    <ListRow
      onPress={onPress}
      chevron={false}
      accessibilityLabel={`${txn.description}, ${money(txn.amountCents, { signed: true })}`}
      leading={<IconBubble emoji={CATEGORY_EMOJI[txn.category] ?? '📦'} color={txn.amountCents > 0 ? colors.green : colors.blue} size={36} />}
      trailing={<Money cents={txn.amountCents} signed variant="label" style={{ fontSize: font.size.md }} />}
    >
      <Text numberOfLines={1} style={{ fontSize: font.size.md, color: colors.ink, fontWeight: font.weight.medium }}>{txn.description || txn.category}</Text>
      <T variant="caption" numberOfLines={1}>{sub}</T>
    </ListRow>
  );
  if (!onDelete) return row;
  // the delete button is a sibling of the (possibly pressable) row, never nested inside it:
  // a button inside a button is invalid on web and unreachable for screen readers
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1, minWidth: 0 }}>{row}</View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${txn.description}`} onPress={onDelete} hitSlop={8} style={({ pressed }) => ({ padding: 4, opacity: pressed ? 0.5 : 1 })}>
        <Text style={{ color: colors.muted, fontSize: 16 }}>✕</Text>
      </Pressable>
    </View>
  );
}

/** how much more the goals on this account claim than it really holds */
export const goalShortfall = (g: SavingsGoal) => (g.linkedBalanceCents == null ? 0 : Math.max(0, (g.linkedGoalsCents ?? 0) - g.linkedBalanceCents));

export function GoalRow({ goal, right }: { goal: SavingsGoal; right?: ReactNode }) {
  const progress = goal.targetCents > 0 ? goal.savedCents / goal.targetCents : 0;
  const done = progress >= 1;
  return (
    <View style={{ gap: space.sm, paddingVertical: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        {/* only the summary is grouped for screen readers; `right` (e.g. a delete button) must stay reachable */}
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.md }} accessible accessibilityLabel={`${goal.name}: ${money(goal.savedCents)} of ${money(goal.targetCents)} saved`}>
          <Text style={{ fontSize: 24 }}>{goal.emoji || '🎯'}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: font.size.md, fontWeight: font.weight.semibold, color: colors.ink }}>{goal.name}</Text>
            <T variant="caption">
              {money(goal.savedCents)} of {money(goal.targetCents)}{goal.targetDate ? ` · by ${shortDate(goal.targetDate)}` : ''}
            </T>
          </View>
          {done ? <Pill text="Reached 🎉" color={colors.green} /> : <T variant="label">{Math.floor(progress * 100)}%</T>}
        </View>
        {right}
      </View>
      <ProgressBar value={progress} color={done ? colors.green : colors.real.accent} />
      {goalShortfall(goal) > 0 ? (
        <T variant="caption" color={colors.orange}>⚠️ The linked account is {money(goalShortfall(goal))} short of what its goals say is saved.</T>
      ) : null}
    </View>
  );
}
