import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { User } from '@familydream/schemas';
import { Avatar, Button, Card, Field, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AvatarPicker, KID_AVATARS, PARENT_AVATARS } from '@/components/onboarding/AvatarPicker';
import { PushCard } from '@/features/notifications/PushCard';
import { confirmAction } from '@/components/shell/AccountButton';
import { FormError, Grid, Page, SectionHeader, Spinner } from '@/components/shell/Page';

export default function AccountScreen() {
  const { user, family, isParent, signOut } = useAuth();
  if (!user) return <Page title="Account"><Spinner /></Page>;

  return (
    <Page
      eyebrow={family?.name}
      title="Account"
      subtitle={isParent ? user.email ?? undefined : 'Your profile'}
      actions={<Avatar emoji={user.avatar} size={48} bg={isParent ? colors.real.tint : colors.play.tint} />}
    >
      <Grid columns={isParent ? 2 : 1}>
        <ProfileCard key={user.id} user={user} isParent={isParent} />
        {isParent ? <ChangePasswordCard email={user.email} /> : null}
      </Grid>

      <PushCard mood={isParent ? 'real' : 'play'} />

      <Card style={{ gap: space.md }}>
        <SectionHeader title="Sign out" />
        <T>{isParent ? 'Sign out of FamilyDream on this device.' : 'All done? Sign out so someone else can play.'}</T>
        <Row wrap>
          <Button
            title="Sign out"
            kind="danger"
            onPress={() => confirmAction('Sign out?', 'You can sign back in any time.', 'Sign out', () => void signOut())}
          />
        </Row>
      </Card>
    </Page>
  );
}

function ProfileCard({ user, isParent }: { user: User; isParent: boolean }) {
  const { refreshMe } = useAuth();
  const update = useApiMutation('updateProfile', { invalidate: ['family', 'familyProfiles'] });
  const options = isParent ? PARENT_AVATARS : KID_AVATARS;
  const [avatar, setAvatar] = useState(user.avatar);
  const [name, setName] = useState(user.displayName);
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (saved) { const t = setTimeout(() => setSaved(false), 2500); return () => clearTimeout(t); } }, [saved]);

  const trimmed = name.trim();
  const nameError = isParent && trimmed.length === 0 ? 'Enter your name' : null;
  const dirty = avatar !== user.avatar || (isParent && trimmed !== user.displayName);
  // keep the current avatar selectable even if it isn't in the default list
  const avatarOptions = options.includes(user.avatar) ? options : [user.avatar, ...options];

  const submit = () => {
    if (!dirty || nameError || update.isPending) return;
    update.mutate(
      { body: isParent ? { displayName: trimmed, avatar } : { avatar } },
      { onSuccess: async () => { await refreshMe(); setSaved(true); } },
    );
  };

  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="Profile" />
      {isParent ? (
        <Field
          label="Your name"
          value={name}
          onChangeText={(v) => { setSaved(false); setName(v); }}
          autoCapitalize="words"
          autoComplete="name"
          accessibilityLabel="Your name"
          maxLength={40}
          error={nameError}
        />
      ) : (
        <T>Hi {user.displayName}! Pick the avatar you like best. A parent can change your name.</T>
      )}
      <AvatarPicker
        value={avatar}
        onChange={(v) => { setSaved(false); setAvatar(v); }}
        options={avatarOptions}
        label="Avatar"
        mood={isParent ? 'real' : 'play'}
      />
      <FormError error={update.error} />
      <Row wrap>
        <Button
          title={saved ? 'Saved ✓' : 'Save profile'}
          mood={isParent ? 'real' : 'play'}
          onPress={submit}
          loading={update.isPending}
          disabled={!dirty || !!nameError}
        />
      </Row>
    </Card>
  );
}

/**
 * Changing the password revokes every refresh token on the server (signs out other devices).
 * This device then signs in again with the new password so it keeps a fresh, valid session.
 */
function ChangePasswordCard({ email }: { email: string | null }) {
  const { signInParent } = useAuth();
  const change = useApiMutation('changePassword', { invalidate: [] });
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [reauthError, setReauthError] = useState<unknown>(null);

  const tooShort = next.length > 0 && next.length < 8;
  const mismatch = confirm.length > 0 && confirm !== next;
  const same = next.length > 0 && next === current;
  const valid = current.length > 0 && next.length >= 8 && confirm === next && !same;

  const submit = () => {
    if (!valid || change.isPending) return;
    setDone(false);
    setReauthError(null);
    const newPassword = next;
    change.mutate(
      { body: { currentPassword: current, newPassword } },
      {
        onSuccess: async () => {
          setCurrent(''); setNext(''); setConfirm('');
          setDone(true);
          if (email) {
            try {
              await signInParent(email, newPassword);
            } catch (e) {
              setReauthError(e);
            }
          }
        },
      },
    );
  };

  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="Change password" />
      <Field
        label="Current password"
        value={current}
        onChangeText={(v) => { setDone(false); setCurrent(v); }}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        accessibilityLabel="Current password"
      />
      <Field
        label="New password"
        value={next}
        onChangeText={(v) => { setDone(false); setNext(v); }}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="At least 8 characters"
        accessibilityLabel="New password"
        error={tooShort ? 'Use at least 8 characters' : same ? 'Pick a different password' : null}
      />
      <Field
        label="Confirm new password"
        value={confirm}
        onChangeText={(v) => { setDone(false); setConfirm(v); }}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        accessibilityLabel="Confirm new password"
        error={mismatch ? "Passwords don't match" : null}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <FormError error={change.error ?? reauthError} />
      {done ? (
        <View>
          <T variant="caption" color={colors.positive}>✅ Password changed. Other devices have been signed out.</T>
        </View>
      ) : null}
      <Row wrap>
        <Button title="Change password" kind="secondary" onPress={submit} loading={change.isPending} disabled={!valid} />
      </Row>
    </Card>
  );
}
