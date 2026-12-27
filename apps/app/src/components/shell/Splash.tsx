import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { Button, T, colors, font, space } from '@familydream/ui';
import { useAuth } from '@/lib/auth';

/** Shown while the stored session is being restored, or when the server can't be reached to do that. */
export function Splash() {
  const { status, refreshMe } = useAuth();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: space.lg }}>
      <Text style={{ fontSize: 44 }}>🌱</Text>
      <Text style={{ fontSize: font.size.xl, fontWeight: font.weight.heavy, color: colors.real.primary }}>FamilyDream</Text>
      {status === 'offline' ? (
        <View style={{ alignItems: 'center', gap: space.md, paddingHorizontal: space.xl }}>
          <T style={{ textAlign: 'center' }}>Can't reach FamilyDream right now. You're still signed in; we'll keep trying.</T>
          {/* a full reload also brings up a sign-in page in front of the server, if there is one */}
          <Button title="Try again" kind="secondary" onPress={() => (Platform.OS === 'web' ? window.location.reload() : void refreshMe())} />
        </View>
      ) : <ActivityIndicator color={colors.real.primary} accessibilityLabel="Loading" />}
    </View>
  );
}
