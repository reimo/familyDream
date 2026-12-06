import { Pressable, Text, View } from 'react-native';
import { T, colors, radius, space } from '@familydream/ui';

export const PARENT_AVATARS = ['🦊', '🐻', '🦉', '🐘', '🦒', '🐼', '🦁', '🐨', '🐧', '🌻', '🌵', '⭐'];
export const KID_AVATARS = ['🦄', '🐢', '🐸', '🐙', '🦖', '🐱', '🐶', '🐰', '🐝', '🦋', '🐬', '🚀'];

/** Tap-to-pick emoji avatar grid (radio group). */
export function AvatarPicker({ value, onChange, options, label = 'Pick an avatar', mood = 'real' }: {
  value: string; onChange: (v: string) => void; options: string[]; label?: string; mood?: 'real' | 'play';
}) {
  return (
    <View style={{ gap: space.xs }}>
      <T variant="label">{label}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((emoji) => {
          const selected = emoji === value;
          return (
            <Pressable
              key={emoji}
              accessibilityRole="radio"
              accessibilityLabel={`Avatar ${emoji}`}
              accessibilityState={{ selected }}
              onPress={() => onChange(emoji)}
              style={{
                width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
                backgroundColor: selected ? colors[mood].tint : colors.surfaceAlt,
                borderWidth: 2, borderColor: selected ? colors[mood].primary : 'transparent',
              }}
            >
              <Text style={{ fontSize: 26 }}>{emoji}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
