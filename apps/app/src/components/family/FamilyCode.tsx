import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Divider, Row, T, colors, radius, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/components/shell/AccountButton';
import { FormError, SectionHeader } from '@/components/shell/Page';
import { timeAgo } from '@/features/notifications/util';

/** "K7MP4XQD" → "K7MP-4XQD": easier to read out loud. Older, word-like codes stay as they are. */
export const showCode = (code: string | undefined) => (code?.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code ?? '—');

export function FamilyCodeCard({ code }: { code: string }) {
  const { refreshMe } = useAuth();
  const rotate = useApiMutation('rotateFamilyCode', { invalidate: ['family'] });
  return (
    <Card style={{ gap: space.sm }}>
      <SectionHeader title="Kid sign-in" />
      <T>The first time on a device, kids type this family code, then use their own PIN:</T>
      <View style={{ alignSelf: 'flex-start', paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: colors.real.tint }}>
        <T variant="title" color={colors.real.primary} style={{ letterSpacing: 3 }}>{showCode(code)}</T>
      </View>
      <T variant="caption">Keep it in the family. If someone else has seen it, make a new one; devices that already signed in keep working.</T>
      <FormError error={rotate.error} />
      <Row wrap>
        <Button
          title="Get a new code"
          kind="secondary"
          loading={rotate.isPending}
          onPress={() => confirmAction('Get a new family code?', 'The old code stops working right away. Devices the kids already use are not affected.', 'New code', () => rotate.mutate({}, { onSuccess: () => void refreshMe() }))}
        />
      </Row>
    </Card>
  );
}

/** devices that skip the family code, with a way to sign one out for good */
export function DevicesCard() {
  const q = useApiQuery('listDevices');
  const remove = useApiMutation('removeDevice', { invalidate: ['listDevices'] });
  return (
    <Card style={{ gap: space.sm }}>
      <SectionHeader title="📱 Kids' devices" />
      <T>Kids on these devices only need their PIN. Remove one that's lost, sold or not yours; it will ask for the family code again.</T>
      <FormError error={q.error ?? remove.error} />
      {q.data?.length === 0 ? <T variant="caption">None yet. A device appears here after a kid signs in on it.</T> : null}
      {q.data?.map((d, i) => (
        <View key={d.id}>
          {i ? <Divider /> : null}
          <Row style={{ justifyContent: 'space-between', paddingVertical: space.sm }} gap={space.md}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="label" color={colors.ink} numberOfLines={1}>{d.label}</T>
              <T variant="caption">Last used {timeAgo(d.lastSeenAt)}</T>
            </View>
            <Button
              title="Remove"
              kind="ghost"
              accessibilityLabel={`Remove ${d.label}`}
              onPress={() => confirmAction('Remove this device?', `${d.label} will need the family code again.`, 'Remove', () => remove.mutate({ params: { id: d.id } }))}
            />
          </Row>
        </View>
      ))}
    </Card>
  );
}
