import { ActivityIndicator, Text, View } from 'react-native';
import { colors, font, space } from '@familydream/ui';

/** Shown while the stored session is being restored. */
export function Splash() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: space.lg }}>
      <Text style={{ fontSize: 44 }}>🌱</Text>
      <Text style={{ fontSize: font.size.xl, fontWeight: font.weight.heavy, color: colors.real.primary }}>FamilyDream</Text>
      <ActivityIndicator color={colors.real.primary} accessibilityLabel="Loading" />
    </View>
  );
}
