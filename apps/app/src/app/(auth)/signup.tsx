import { useState } from 'react';
import { View } from 'react-native';
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from '@familydream/schemas';
import { Button, ChipGroup, Field, T, colors, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { BackLink, FormError, TextLink } from '@/components/shell/Page';
import { AvatarPicker, PARENT_AVATARS } from '@/components/onboarding/AvatarPicker';
import { router } from 'expo-router';

export default function SignUp() {
  const { signUp } = useAuth();
  const config = useApiQuery('config');
  const [familyName, setFamilyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatar, setAvatar] = useState(PARENT_AVATARS[0]!);
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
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
      await signUp({ familyName: familyName.trim(), displayName: displayName.trim(), avatar, email: email.trim().toLowerCase(), password, currency });
      // the (auth) layout sends a freshly signed-up parent to /family/setup
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (config.data?.signupOpen === false) {
    return (
      <AuthFrame>
        <View style={{ gap: space.md }}>
          <BackLink fallback="/welcome" />
          <T variant="title">Sign-up is closed</T>
          <T>This FamilyDream server belongs to one family. If that's yours, ask a parent who already has an account to add you in Family → Add a parent.</T>
          <Button title="Sign in" onPress={() => router.replace('/login')} />
        </View>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame maxWidth={480}>
      <View style={{ gap: space.xs }}>
        <BackLink fallback="/welcome" />
        <T variant="title">Create your family</T>
        <T>You'll be the first parent. Next you can add your kids so they can start playing.</T>
      </View>
      <Field label="Family name" value={familyName} onChangeText={setFamilyName} placeholder="e.g. The Rivera Family" autoCapitalize="words" accessibilityLabel="Family name" maxLength={60} />
      <View style={{ gap: space.xs }}>
        <ChipGroup label="Currency" value={currency} onChange={setCurrency} options={CURRENCY_CODES.map((c) => ({ value: c, label: CURRENCIES[c].symbol.trim() === c ? c : `${c} ${CURRENCIES[c].symbol.trim()}` }))} />
        <T variant="caption">{CURRENCIES[currency].name}. Used for real and play money. It can&apos;t be changed later.</T>
      </View>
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
