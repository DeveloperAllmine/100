import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';

export function Button({ title, loading, disabled, ...rest }: PressableProps & { title: string; loading?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.text, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
      {...rest}>
      {loading ? <ActivityIndicator color={theme.background} /> : <ThemedText style={{ color: theme.background, fontWeight: 700 }}>{title}</ThemedText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.four },
});
