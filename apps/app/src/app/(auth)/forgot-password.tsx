import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Field, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { BackLink, FormError, TextLink } from '@/components/shell/Page';

export default function ForgotPassword() {
  const request = useApiMutation('requestPasswordReset', { invalidate: [] });
  const config = useApiQuery('config');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const valid = /\S+@\S+\.\S+/.test(email.trim());
  const submit = () => {
    if (!valid || request.isPending) return;
    request.mutate({ body: { email: email.trim().toLowerCase() } }, { onSuccess: () => setSent(true) });
  };

  return (
    <AuthFrame>
      <View style={{ gap: space.xs }}>
        <BackLink fallback="/login" />
        <T variant="title">Reset your password</T>
        <T>For parent accounts. Kids: ask a parent to set a new PIN for you.</T>
      </View>

      {config.data?.emailReset === false && !config.data.demo ? (
        <Card style={{ gap: space.sm }}>
          <T variant="heading">Email isn't set up on this server</T>
          <T>Ask whoever runs FamilyDream at home to make a reset link for you. On the computer it runs on:</T>
          <T variant="label" color={colors.ink}>pnpm home:reset-link your@email</T>
        </Card>
      ) : sent ? (
        <Card style={{ gap: space.sm }}>
          <T variant="heading">Check your email</T>
          <T>If that email belongs to a parent account, we've sent a link. It expires in 30 minutes.</T>
          {__DEV__ ? (
            <T variant="caption" color={colors.inkSoft}>
              Dev: no real email is sent. The link is printed in the API log and saved under apps/api/.outbox.
            </T>
          ) : null}
          <Button title="Back to sign in" kind="secondary" onPress={() => router.replace('/login')} />
          <View style={{ alignItems: 'center' }}>
            <TextLink title="Send another link" onPress={() => setSent(false)} />
          </View>
        </Card>
      ) : (
        <>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            placeholder="you@example.com"
            accessibilityLabel="Email"
            returnKeyType="send"
            onSubmitEditing={submit}
          />
          <FormError error={request.error} />
          <Button title="Send reset link" onPress={submit} loading={request.isPending} disabled={!valid} />
        </>
      )}
    </AuthFrame>
  );
}
