import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import type { Member } from '@familydream/schemas';
import { Button, Card, Field, Row, Stepper, T, colors, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormError, SectionHeader } from '@/components/shell/Page';
import { AvatarPicker, KID_AVATARS, PARENT_AVATARS } from './AvatarPicker';

const thisYear = () => new Date().getFullYear();

/**
 * Two-tap confirm that works the same on web and native (no window.confirm / Alert):
 * the first tap reveals a warning with the real destructive button and a cancel.
 */
export function ConfirmButton({ title, confirmTitle, warning, onConfirm, loading, disabled, icon }: {
  title: string; confirmTitle: string; warning: ReactNode; onConfirm: () => void; loading?: boolean; disabled?: boolean; icon?: string;
}) {
  const [armed, setArmed] = useState(false);
  if (!armed) return <Button title={title} icon={icon} kind="secondary" disabled={disabled} onPress={() => setArmed(true)} />;
  return (
    <View style={{ gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.negative }}>
      {typeof warning === 'string' ? <T color={colors.ink}>{warning}</T> : warning}
      <Row wrap gap={space.sm}>
        <Button title={confirmTitle} kind="danger" loading={loading} disabled={disabled} onPress={onConfirm} />
        <Button title="Cancel" kind="ghost" disabled={loading} onPress={() => setArmed(false)} />
      </Row>
    </View>
  );
}

/** Edit a member's name, avatar and (kids only) age. */
export function EditMemberCard({ member }: { member: Member }) {
  const { user, refreshMe } = useAuth();
  const isKid = member.role === 'CHILD';
  const update = useApiMutation('updateMember', { invalidate: ['family', 'gameOverview', 'familyProfiles'] });
  const [name, setName] = useState(member.displayName);
  const [avatar, setAvatar] = useState(member.avatar);
  const [age, setAge] = useState(member.birthYear ? thisYear() - member.birthYear : 9);
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (saved) { const t = setTimeout(() => setSaved(false), 2500); return () => clearTimeout(t); } }, [saved]);

  const base = isKid ? KID_AVATARS : PARENT_AVATARS;
  const options = base.includes(member.avatar) ? base : [member.avatar, ...base];
  const origAge = member.birthYear ? thisYear() - member.birthYear : null;
  const trimmed = name.trim();
  const changed = trimmed !== member.displayName || avatar !== member.avatar || (isKid && age !== origAge);
  const valid = trimmed.length > 0 && trimmed.length <= 40;

  const submit = () => {
    if (!valid || !changed) return;
    update.mutate(
      {
        params: { id: member.id },
        body: {
          ...(trimmed !== member.displayName ? { displayName: trimmed } : {}),
          ...(avatar !== member.avatar ? { avatar } : {}),
          ...(isKid && age !== origAge ? { birthYear: thisYear() - age } : {}),
        },
      },
      { onSuccess: () => { setSaved(true); if (member.id === user?.id) void refreshMe(); } },
    );
  };

  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title={isKid ? 'Profile' : 'Edit profile'} />
      <Field label="Name" value={name} onChangeText={(v) => { setSaved(false); setName(v); }} autoCapitalize="words" maxLength={40} accessibilityLabel={`Name for ${member.displayName}`} error={valid ? null : 'Please enter a name'} />
      {isKid ? (
        <View style={{ gap: space.xs }}>
          <T variant="label">Age</T>
          <Stepper label="Age" value={age} onChange={(v) => { setSaved(false); setAge(v); }} min={4} max={18} format={(v) => `${v} years`} />
        </View>
      ) : null}
      <AvatarPicker value={avatar} onChange={(v) => { setSaved(false); setAvatar(v); }} options={options} mood={isKid ? 'play' : 'real'} />
      <FormError error={update.error} />
      <Row wrap>
        <Button title={saved ? 'Saved ✓' : 'Save profile'} onPress={submit} loading={update.isPending} disabled={!valid || !changed} />
      </Row>
    </Card>
  );
}

/** Remove a member (kid or co-parent) with an in-app confirm step. */
export function RemoveMemberCard({ member, onRemoved }: { member: Member; onRemoved?: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  // invalidate manually *after* navigating away: refetching 'family' first would unmount this screen
  // (the member disappears) before the mutate-level onSuccess could run
  const remove = useApiMutation('removeMember', { invalidate: [] });
  const onSuccess = () => {
    onRemoved?.();
    for (const key of ['family', 'familyProfiles', 'approvals', 'gameOverview', 'notifications']) void qc.invalidateQueries({ queryKey: [key] });
  };
  const isKid = member.role === 'CHILD';
  const isSelf = member.id === user?.id;
  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title={`Remove ${member.displayName}`} />
      {isSelf ? (
        <T>You can't remove yourself. Another parent can remove you, or you can delete the whole family from the Danger zone.</T>
      ) : (
        <>
          <T>
            {isKid
              ? `Deletes ${member.displayName}'s profile and all their game data: wallets, chores, loans, investments, lessons and badges.`
              : `${member.displayName} will no longer be able to sign in. Family money data stays.`}
          </T>
          <ConfirmButton
            title={`Remove ${member.displayName}`}
            icon="🗑️"
            confirmTitle="Yes, remove for good"
            warning={`This can't be undone. Remove ${member.displayName} from the family?`}
            loading={remove.isPending}
            onConfirm={() => remove.mutate({ params: { id: member.id } }, { onSuccess })}
          />
          <FormError error={remove.error} />
        </>
      )}
    </Card>
  );
}
