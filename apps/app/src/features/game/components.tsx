import { Pressable, Text, View } from 'react-native';
import { getAchievement } from '@familydream/content';
import type { Bucket, CashOut, VirtualTxn, XpState } from '@familydream/schemas';
import { Button, Card, Pill, ProgressBar, Row, T, colors, font, radius, space } from '@familydream/ui';
import { Banner } from '../shared/controls';
import { BUCKET_META, fmt, safe } from '../shared/util';

/** cash and store requests go through the same steps */
export const REQUEST_STATE: Record<CashOut['state'], { text: string; color: string }> = {
  WAITING: { text: 'Waiting for a yes', color: colors.orange },
  OWED: { text: 'Approved: cash is coming', color: colors.blue },
  DELIVERED: { text: 'Got it ✓', color: colors.green },
  DECLINED: { text: 'Not this time', color: colors.red },
};

export function LevelBadge({ xp, compact }: { xp: XpState; compact?: boolean }) {
  const into = Math.max(0, xp.intoLevel);
  const size = Math.max(1, xp.levelSize);
  return (
    <View style={{ gap: 6, flex: compact ? undefined : 1 }} accessible accessibilityLabel={`Level ${xp.level}, ${xp.levelName}. ${into} of ${size} XP to next level`}>
      <Row gap={space.sm}>
        <View style={{ backgroundColor: colors.purple, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text style={{ color: '#fff', fontWeight: font.weight.heavy, fontSize: font.size.sm }}>LV {xp.level}</Text>
        </View>
        <T variant="label" color={colors.purple}>{xp.levelName}</T>
      </Row>
      <ProgressBar value={into / size} color={colors.orange} track={`${colors.purple}22`} height={12} />
      <T variant="caption">{into} / {size} XP to next level · {xp.xp} XP total</T>
    </View>
  );
}

export function BucketCard({ bucket, cents, onPress, sub }: { bucket: Bucket; cents: number; onPress?: () => void; sub?: string }) {
  const m = BUCKET_META[bucket];
  const body = (
    <Card style={{ gap: space.xs, borderTopWidth: 5, borderTopColor: m.color, minHeight: 112 }}>
      <Row gap={space.sm}>
        <Text style={{ fontSize: 22 }}>{m.emoji}</Text>
        <T variant="label" color={m.color}>{m.label.toUpperCase()}</T>
      </Row>
      <T variant="title" style={{ fontVariant: ['tabular-nums'] }}>{fmt(cents)}</T>
      <T variant="caption">{sub ?? m.blurb}</T>
    </Card>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${m.label}: ${fmt(cents)}`} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      {body}
    </Pressable>
  );
}

const TXN_META: Record<VirtualTxn['type'], { emoji: string; label: string }> = {
  ALLOWANCE: { emoji: '💵', label: 'Allowance' },
  CHORE: { emoji: '🧹', label: 'Chore reward' },
  REWARD: { emoji: '🎁', label: 'Bonus' },
  TRANSFER: { emoji: '🔀', label: 'Moved money' },
  SPEND: { emoji: '🛍️', label: 'Spent' },
  GIVE: { emoji: '💝', label: 'Gave' },
  INTEREST: { emoji: '✨', label: 'Interest' },
  LOAN_DISBURSE: { emoji: '🏦', label: 'Loan received' },
  LOAN_PAYMENT: { emoji: '📆', label: 'Loan payment' },
  INVEST_BUY: { emoji: '🌱', label: 'Bought fund' },
  INVEST_SELL: { emoji: '💰', label: 'Sold fund' },
  CASH_OUT: { emoji: '💵', label: 'Cashed out' },
  MATCH: { emoji: '🤝', label: 'Family match' },
  STORE: { emoji: '🏪', label: 'Family store' },
};

export function TxnRow({ t }: { t: VirtualTxn }) {
  const meta = TXN_META[t.type] ?? { emoji: '•', label: t.type };
  const title = t.memo || (t.type === 'TRANSFER' && t.toBucket ? `${BUCKET_META[t.bucket].label} → ${BUCKET_META[t.toBucket].label}` : t.category || meta.label);
  const amountColor = t.type === 'TRANSFER' ? colors.inkSoft : t.amountCents >= 0 ? colors.green : colors.ink;
  const shown = t.type === 'TRANSFER' ? Math.abs(t.amountCents) : t.amountCents;
  return (
    <Row style={{ paddingVertical: space.sm }} gap={space.md}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18 }}>{meta.emoji}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="label" color={colors.ink} numberOfLines={1}>{title}</T>
        <Row gap={space.xs}>
          <T variant="caption">{meta.label} · Month {t.gameMonth}</T>
          {t.status === 'PENDING' ? <Pill text="Waiting" color={colors.orange} /> : t.status === 'REJECTED' ? <Pill text="Not approved" color={colors.red} /> : null}
        </Row>
      </View>
      <Text style={{ fontWeight: font.weight.bold, color: amountColor, fontVariant: ['tabular-nums'], textDecorationLine: t.status === 'REJECTED' ? 'line-through' : 'none' }}>
        {fmt(shown, { signed: t.type !== 'TRANSFER' })}
      </Text>
    </Row>
  );
}

export function ActivityList({ txns, empty = 'Nothing yet — your money moves will show up here.' }: { txns: VirtualTxn[]; empty?: string }) {
  if (!txns.length) return <T variant="caption">{empty}</T>;
  return <View>{txns.map((t) => <TxnRow key={t.id} t={t} />)}</View>;
}

export function AchievementCelebration({ ids, xpGained, onDismiss }: { ids: string[]; xpGained?: number; onDismiss?: () => void }) {
  if (!ids.length && !xpGained) return null;
  const defs = ids.map((id) => safe(() => getAchievement(id), undefined) ?? { id, title: id.replace(/-/g, ' '), emoji: '🏅', description: '', xp: 0 });
  const title = ids.length ? (ids.length === 1 ? `New trophy: ${defs[0]!.title}!` : `${ids.length} new trophies!`) : `+${xpGained} XP!`;
  return (
    <View>
      <Banner emoji="🎉" title={title} color={colors.orange} body={xpGained && ids.length ? `+${xpGained} XP` : undefined} style={onDismiss ? { paddingRight: space.xl + space.md } : undefined}>
        {defs.length ? (
          <Row wrap gap={space.sm} style={{ marginTop: space.xs }}>
            {defs.map((d) => <Pill key={d.id} text={`${d.emoji} ${d.title}`} color={colors.purple} />)}
          </Row>
        ) : null}
        {onDismiss ? (
          <Row style={{ marginTop: space.sm }}>
            <Button mood="play" kind="secondary" icon="👍" title="Nice!" onPress={onDismiss} />
          </Row>
        ) : null}
      </Banner>
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Close celebration"
          hitSlop={8}
          style={({ pressed }) => ({ position: 'absolute', top: space.sm, right: space.sm, padding: 6, opacity: pressed ? 0.5 : 1 })}
        >
          <Text style={{ fontSize: 16, color: colors.muted }}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PendingNotice({ count, young }: { count: number; young?: boolean }) {
  if (!count) return null;
  return (
    <Banner
      emoji="⏳"
      color={colors.yellow}
      title={young ? 'Waiting for a grown-up to approve' : `${count} request${count > 1 ? 's' : ''} waiting for approval`}
      body={young ? `${count} thing${count > 1 ? 's are' : ' is'} waiting for a yes.` : 'A grown-up will check soon. You can keep playing meanwhile.'}
    />
  );
}

/** Shown when a parent has hidden a feature for this child. */
export function FeatureLocked({ feature }: { feature: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: space.lg }}>
      <Card style={{ alignItems: 'center', gap: space.sm, maxWidth: 480, alignSelf: 'center', width: '100%' }}>
        <Text style={{ fontSize: 44 }}>🔒</Text>
        <T variant="heading">{feature} is locked for now</T>
        <T style={{ textAlign: 'center' }}>Ask a grown-up to turn it on when you're ready.</T>
      </Card>
    </View>
  );
}
