import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, Button, Field, T, colors, font, radius, space } from '@familydream/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AuthFrame } from '@/components/shell/AuthFrame';
import { DemoHint } from '@/components/shell/DemoHint';
import { BackLink, FormError } from '@/components/shell/Page';
import { errorMessage } from '@/components/shell/errors';
import { ApiRequestError } from '@familydream/schemas';

type Profile = { id: string; displayName: string; avatar: string };
const PIN_LEN = 4;

export default function KidLogin() {
  const { signInPin, rememberedFamily } = useAuth();
  const [code, setCode] = useState('');
  const [family, setFamily] = useState<{ code: string | null; name: string; profiles: Profile[] } | null>(null);
  const [checking, setChecking] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // a device that signed in before goes straight to "Who's playing?"
  useEffect(() => {
    let live = true;
    void rememberedFamily().then((r) => {
      if (!live) return;
      if (r?.profiles.length) setFamily({ code: null, name: r.familyName, profiles: r.profiles });
      setChecking(false);
    });
    return () => { live = false; };
    // once, when the screen opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const findFamily = async (typed?: string) => {
    const c = (typed ?? code).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!c || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await api.call('familyProfiles', { params: { code: c } });
      if (r.profiles.length === 0) setError('No kid profiles in this family yet. Ask a parent to add you!');
      else setFamily({ code: c, name: r.familyName, profiles: r.profiles });
    } catch (e) {
      setError(e instanceof ApiRequestError && e.status === 404 ? "Hmm, we couldn't find that family code. Check with a parent!" : errorMessage(e));
    } finally { setBusy(false); }
  };

  const submitPin = async (full: string) => {
    if (!family || !profile) return;
    setBusy(true); setError(null);
    try {
      await signInPin(family.code, profile.id, full);
      // the (auth) layout redirects once signed in
    } catch (e) {
      setError(e instanceof ApiRequestError && (e.status === 401 || e.status === 400) ? (e.code === 'DEVICE_UNKNOWN' ? 'This device was signed out by a parent. Go back and type the family code.' : "That PIN didn't match. Try again!") : errorMessage(e));
      setPin('');
      setBusy(false);
    }
  };
  const addDigit = (d: string) => {
    if (busy || pin.length >= PIN_LEN) return;
    const next = pin + d;
    setPin(next);
    if (next.length === PIN_LEN) void submitPin(next);
  };

  // ---- step 3: PIN pad ----
  if (family && profile) {
    return (
      <AuthFrame mood="play" maxWidth={400}>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <View style={{ alignSelf: 'stretch' }}>
            <BackLinkButton label="Not you?" onPress={() => { setProfile(null); setPin(''); setError(null); }} />
          </View>
          <Avatar emoji={profile.avatar} size={72} bg={colors.play.tint} />
          <T variant="title">Hi, {profile.displayName}!</T>
          <T>Enter your secret PIN</T>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.lg }} accessibilityLabel={`${pin.length} of ${PIN_LEN} digits entered`}>
          {Array.from({ length: PIN_LEN }).map((_, i) => (
            <View key={i} style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.play.primary, backgroundColor: i < pin.length ? colors.play.primary : 'transparent' }} />
          ))}
        </View>
        {error ? <FormError error={error} /> : null}
        {busy ? <ActivityIndicator color={colors.play.primary} /> : null}
        <PinPad
          disabled={busy}
          onDigit={addDigit}
          onDelete={() => setPin((p) => p.slice(0, -1))}
        />
        <DemoHint variant="kid" />
      </AuthFrame>
    );
  }

  // ---- step 2: who are you? ----
  if (family) {
    return (
      <AuthFrame mood="play">
        <View style={{ gap: space.xs }}>
          <BackLinkButton label="Different family" onPress={() => { setFamily(null); setError(null); }} />
          <T variant="title">Who's playing?</T>
          <T>{family.name}</T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, justifyContent: 'center' }}>
          {family.profiles.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`I'm ${p.displayName}`}
              onPress={() => { setProfile(p); setPin(''); setError(null); }}
              style={({ pressed }) => ({
                width: 130, alignItems: 'center', gap: space.sm, padding: space.lg, borderRadius: radius.lg,
                backgroundColor: colors.play.tint, borderWidth: 2, borderColor: pressed ? colors.play.primary : 'transparent',
              })}
            >
              <Avatar emoji={p.avatar} size={64} bg={colors.surface} />
              <Text style={{ fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors.ink }}>{p.displayName}</Text>
            </Pressable>
          ))}
        </View>
        <FormError error={error} />
      </AuthFrame>
    );
  }

  if (checking) {
    return (
      <AuthFrame mood="play">
        <ActivityIndicator color={colors.play.primary} accessibilityLabel="Loading" />
      </AuthFrame>
    );
  }

  // ---- step 1: family code ----
  return (
    <AuthFrame mood="play">
      <View style={{ gap: space.xs }}>
        <BackLink fallback="/welcome" />
        <T variant="title">Kid sign in 🎮</T>
        <T>Type your family code. A parent can find it in the Family tab. You only need it the first time on this device.</T>
      </View>
      <Field
        label="Family code"
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="ABCD-2345"
        accessibilityLabel="Family code"
        returnKeyType="go"
        onSubmitEditing={(e) => findFamily(e.nativeEvent.text)}
        style={{ fontSize: 22, letterSpacing: 4, textAlign: 'center', fontWeight: '700' }}
        maxLength={16}
      />
      <FormError error={error} />
      <Button title="Next" mood="play" onPress={() => findFamily()} loading={busy} disabled={!code.trim()} />
      <DemoHint variant="kid" />
    </AuthFrame>
  );
}

function BackLinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
      <Text style={{ color: colors.play.primary, fontWeight: font.weight.semibold, fontSize: font.size.sm }}>‹ {label}</Text>
    </Pressable>
  );
}

function PinPad({ onDigit, onDelete, disabled }: { onDigit: (d: string) => void; onDelete: () => void; disabled?: boolean }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md, alignSelf: 'center', width: 3 * 80 + 2 * space.md }}>
      {keys.map((k, i) =>
        k === '' ? <View key={i} style={{ width: 80, height: 72 }} /> : (
          <Pressable
            key={i}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={k === '⌫' ? 'Delete digit' : k}
            onPress={() => (k === '⌫' ? onDelete() : onDigit(k))}
            style={({ pressed }) => ({
              width: 80, height: 72, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center',
              backgroundColor: pressed ? colors.play.primary : k === '⌫' ? colors.surfaceAlt : colors.play.tint,
              opacity: disabled ? 0.5 : 1,
            })}
          >
            {({ pressed }) => (
              <Text style={{ fontSize: 30, fontWeight: font.weight.bold, color: pressed ? '#fff' : colors.play.primary, fontVariant: ['tabular-nums'] }}>{k}</Text>
            )}
          </Pressable>
        ),
      )}
    </View>
  );
}
