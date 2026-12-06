import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font, radius, shadow, space } from '@familydream/ui';
import { useLayout } from './layout';

/** Centered card frame for the sign-in screens. */
export function AuthFrame({ children, mood = 'real', maxWidth = 440 }: { children: ReactNode; mood?: 'real' | 'play'; maxWidth?: number }) {
  const insets = useSafeAreaInsets();
  const { isTablet } = useLayout();
  const bg = mood === 'play' ? colors.play.tint : colors.bg;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }}
      >
        <View style={{ width: '100%', maxWidth, gap: space.xl }}>
          <View style={{ alignItems: 'center', gap: space.xs }}>
            <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: colors[mood].primary, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 30 }}>🌱</Text>
            </View>
            <Text style={{ fontSize: font.size.xl, fontWeight: font.weight.heavy, color: colors[mood].primary, letterSpacing: -0.4 }}>FamilyDream</Text>
          </View>
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.xl, padding: isTablet ? space.xxl : space.xl, gap: space.lg, ...shadow.card }}>
            {children}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
