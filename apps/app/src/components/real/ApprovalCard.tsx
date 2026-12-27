import { Text, View } from 'react-native';
import type { ApprovalItem } from '@familydream/schemas';
import { Avatar, Button, Money, Pill, Row, T, colors, font, space } from '@familydream/ui';
import { KIND_META } from './approvals';
import { shortDate } from './format';

export function ApprovalRow({ item, onDecide, busy }: { item: ApprovalItem; onDecide: (d: 'APPROVE' | 'REJECT') => void; busy?: boolean }) {
  const meta = KIND_META[item.kind];
  return (
    <View style={{ gap: space.md, paddingVertical: space.md }}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Avatar emoji={item.requester.avatar} size={44} bg={colors.play.tint} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Row gap={space.sm} wrap>
            <Text style={{ fontWeight: font.weight.bold, color: colors.ink, fontSize: font.size.md }}>{item.requester.displayName}</Text>
            <Pill text={`${meta.emoji} ${meta.label}`} color={colors.play.primary} />
          </Row>
          <Text style={{ color: colors.ink, fontSize: font.size.md }}>{item.title}</Text>
          {item.memo ? <T variant="caption">“{item.memo}”</T> : null}
          <T variant="caption">{shortDate(item.createdAt)}</T>
        </View>
        <Money cents={item.amountCents} variant="heading" />
      </Row>
      <Row gap={space.sm}>
        <Button title="Approve" accessibilityLabel={`Approve ${item.title} for ${item.requester.displayName}`} icon="✓" onPress={() => onDecide('APPROVE')} disabled={busy} style={{ flex: 1 }} />
        <Button title="Decline" accessibilityLabel={`Decline ${item.title} for ${item.requester.displayName}`} kind="secondary" onPress={() => onDecide('REJECT')} disabled={busy} style={{ flex: 1 }} />
      </Row>
    </View>
  );
}
