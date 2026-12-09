import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from 'react-native';

import { Palette, Radius, Spacing, text } from '@/constants/theme';

import { ThemedText } from './themed-text';

const variants = {
  /** Ekranın tek ana eylemi */
  primary: { backgroundColor: Palette.violet, color: Palette.onViolet, boxShadow: '0 8px 28px rgba(124, 77, 255, 0.5)' },
  /** Yalnız katılma */
  sky: { backgroundColor: Palette.sky, color: Palette.onBright, boxShadow: '0 8px 28px rgba(61, 214, 255, 0.35)' },
  /** İkincil eylem */
  ghost: { backgroundColor: Palette.surfaceRaised, color: Palette.ink, borderWidth: 1, borderColor: Palette.line },
  /** Fotoğraf ya da renkli içerik üstünde */
  glass: { backgroundColor: Palette.glassFill, color: Palette.ink, borderWidth: 1, borderColor: Palette.glassStroke },
} as const;

export type ButtonVariant = keyof typeof variants;

export function Button({
  title,
  loading,
  disabled,
  variant = 'primary',
  compact,
  ...rest
}: PressableProps & { title: string; loading?: boolean; variant?: ButtonVariant; compact?: boolean }) {
  const { color, ...look } = variants[variant];
  const off = !!(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: !!loading }}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        look,
        disabled && styles.disabled,
        { transform: [{ scale: pressed ? 0.96 : 1 }] },
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <ThemedText style={[styles.label, { color: disabled ? Palette.inkMuted : color }]}>{title}</ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 52, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.four },
  compact: { minHeight: 44, paddingHorizontal: 18 },
  label: { fontWeight: 700, ...text(15) },
  disabled: { backgroundColor: Palette.surfaceRaised, boxShadow: 'none' },
});
