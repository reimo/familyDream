import { Pressable, Text, View } from 'react-native';
import type { Member } from '@familydream/schemas';
import { Avatar, T, colors, font, radius, space } from '@familydream/ui';

/** Pick one kid by avatar. */
export function KidPicker({ kids, value, onChange, label = 'For' }: { kids: Member[]; value: string | null; onChange: (id: string) => void; label?: string }) {
  return (
    <View style={{ gap: space.xs }}>
      <T variant="label">{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {kids.map((k) => {
          const active = k.id === value;
          return (
            <Pressable
              key={k.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={k.displayName}
              onPress={() => onChange(k.id)}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, paddingLeft: 6, paddingRight: space.lg,
                borderRadius: radius.pill, borderWidth: 2, borderColor: active ? colors.play.primary : colors.line,
                backgroundColor: active ? colors.play.tint : colors.surface, opacity: pressed ? 0.8 : 1,
              })}
            >
              <Avatar emoji={k.avatar} size={32} bg={colors.surface} />
              <Text style={{ fontWeight: font.weight.bold, color: active ? colors.play.primary : colors.ink }}>{k.displayName}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
