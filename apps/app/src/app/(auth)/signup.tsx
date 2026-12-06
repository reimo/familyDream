import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field, T, colors, space } from '@familydream/ui';
import { useAuth } from '@/lib/auth';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { BackLink, FormError, TextLink } from '@/components/shell/Page';
import { AvatarPicker, PARENT_AVATARS } from '@/components/onboarding/AvatarPicker';
import { router } from 'expo-router';

export default function SignUp() {
  const { signUp } = useAuth();
  const [familyName, setFamilyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState(PARENT_AVATARS[0]!);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const emailOk = /\S+@\S+\.\S+/.test(email.trim());
  const valid = familyName.trim().length > 0 && displayName.trim().length > 0 && emailOk && password.length >= 8;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signUp({ familyName: familyName.trim(), displayName: displayName.trim(), avatar, email: email.trim().toLowerCase(), password, currency: 'USD' });
      // the (auth) layout sends a freshly signed-up parent to /family/setup
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame maxWidth={480}>
      <View style={{ gap: space.xs }}>
        <BackLink fallback="/welcome" />
        <T variant="title">Create your family</T>
        <T>You'll be the first parent. Next you can add your kids so they can start playing.</T>
      </View>
      <Field label="Family name" value={familyName} onChangeText={setFamilyName} placeholder="e.g. The Rivera Family" autoCapitalize="words" accessibilityLabel="Family name" maxLength={60} />
      <Field label="Your name" value={displayName} onChangeText={setDisplayName} placeholder="e.g. Alex Rivera" autoCapitalize="words" autoComplete="name" accessibilityLabel="Your name" maxLength={40} />
      <AvatarPicker value={avatar} onChange={setAvatar} options={PARENT_AVATARS} label="Your avatar" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" placeholder="you@example.com" accessibilityLabel="Email" />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        placeholder="At least 8 characters"
        accessibilityLabel="Password"
        error={password && password.length < 8 ? 'Use at least 8 characters' : null}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <FormError error={error} />
      <Button title="Create family" onPress={submit} loading={busy} disabled={!valid} />
      <T variant="caption" color={colors.inkSoft} style={{ textAlign: 'center' }}>
        Kids don't need an email. You'll give each one a 4-digit PIN.
      </T>
      <View style={{ alignItems: 'center' }}>
        <TextLink title="Already have an account? Sign in" onPress={() => router.replace('/login')} />
      </View>
    </AuthFrame>
  );
}
