import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ApiRequestError } from '@familydream/schemas';
import { Button, Card, EmptyState, Field, T, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { BackLink, FormError, TextLink } from '@/components/shell/Page';

/** Landing page for the emailed link: /reset-password?token=… (web) or familydream://reset-password?token=… */
export default function ResetPassword() {
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  // keep the token in memory only: capture it once, then drop it from the address bar and history (web)
  const [token] = useState(() => (Array.isArray(params.token) ? params.token[0] : params.token));
  useEffect(() => {
    if (Platform.OS === 'web' && token && globalThis.location?.search.includes('token=')) {
      globalThis.history?.replaceState(null, '', '/reset-password');
    }
  }, [token]);
  const { status, signOut } = useAuth();
  const reset = useApiMutation('resetPassword', { invalidate: [] });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);

  const tooShort = password.length > 0 && password.length < 8;
  const mismatch = confirm.length > 0 && confirm !== password;
  const valid = password.length >= 8 && confirm === password;
  const linkDead = reset.error instanceof ApiRequestError && reset.error.code === 'INVALID_RESET_TOKEN';

  const submit = () => {
    if (!token || !valid || reset.isPending) return;
    reset.mutate({ body: { token, password } }, { onSuccess: () => setDone(true) });
  };

  if (!token || token.length < 20) {
    return (
      <AuthFrame>
        <Card style={{ gap: space.md }}>
          <EmptyState emoji="🔗" title="This link is incomplete" />
          <T style={{ textAlign: 'center' }}>Open the link from your email again, or ask for a new one.</T>
          <Button title="Get a new link" onPress={() => router.replace('/forgot-password')} />
        </Card>
      </AuthFrame>
    );
  }

  if (done) {
    return (
      <AuthFrame>
        <Card style={{ gap: space.md }}>
          <EmptyState emoji="✅" title="Password updated" />
          <T style={{ textAlign: 'center' }}>You can sign in with your new password now. Other devices were signed out.</T>
          <Button
            title="Sign in"
            onPress={async () => {
              // a reset done while signed in revoked that session too: start clean
              if (status === 'signedIn') await signOut();
              router.replace('/login');
            }}
          />
        </Card>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <View style={{ gap: space.xs }}>
        <BackLink fallback="/login" />
        <T variant="title">Choose a new password</T>
        <T>Use at least 8 characters.</T>
      </View>
      <Field
        label="New password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="At least 8 characters"
        accessibilityLabel="New password"
        error={tooShort ? 'Use at least 8 characters' : null}
      />
      <Field
        label="Confirm new password"
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="Type it again"
        accessibilityLabel="Confirm new password"
        error={mismatch ? "Passwords don't match" : null}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <FormError error={reset.error} />
      {linkDead ? (
        <Button title="Get a new link" kind="secondary" onPress={() => router.replace('/forgot-password')} />
      ) : (
        <Button title="Set new password" onPress={submit} loading={reset.isPending} disabled={!valid} />
      )}
      <View style={{ alignItems: 'center' }}>
        <TextLink title="Back to sign in" onPress={() => router.replace('/login')} />
      </View>
    </AuthFrame>
  );
}
