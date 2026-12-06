import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field, T, space } from '@familydream/ui';
import { useAuth } from '@/lib/auth';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { DemoHint } from '@/components/shell/DemoHint';
import { BackLink, FormError, TextLink } from '@/components/shell/Page';
import { router } from 'expo-router';

export default function ParentLogin() {
  const { signInParent } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const valid = /\S+@\S+\.\S+/.test(email.trim()) && password.length > 0;
  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signInParent(email.trim().toLowerCase(), password);
      // the (auth) layout redirects once status flips to signedIn
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <View style={{ gap: space.xs }}>
        <BackLink fallback="/welcome" />
        <T variant="title">Parent sign in</T>
        <T>Your family's real money stays private to parents.</T>
      </View>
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
        returnKeyType="next"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        placeholder="••••••••"
        accessibilityLabel="Password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <View style={{ alignItems: 'flex-end', marginTop: -space.md }}>
        <TextLink title="Forgot password?" onPress={() => router.push('/forgot-password')} />
      </View>
      <FormError error={error} />
      <Button title="Sign in" onPress={submit} loading={busy} disabled={!valid} />
      <DemoHint variant="parent" />
    </AuthFrame>
  );
}
