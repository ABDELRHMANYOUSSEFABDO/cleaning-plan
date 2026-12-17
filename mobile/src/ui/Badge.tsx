import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export type Tone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export function useToneColors(tone: Tone) {
  const { colors } = useTheme();
  return {
    neutral: { fg: colors.textMuted, bg: colors.surfaceMuted },
    primary: { fg: colors.primary, bg: colors.primaryMuted },
    accent: { fg: colors.accentText, bg: colors.accentMuted },
    success: { fg: colors.success, bg: colors.successMuted },
    warning: { fg: colors.warning, bg: colors.warningMuted },
    danger: { fg: colors.danger, bg: colors.dangerMuted },
    info: { fg: colors.info, bg: colors.infoMuted },
  }[tone];
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
  dot,
}: {
  label: string;
  tone?: Tone;
  icon?: ComponentProps<typeof Ionicons>['name'];
  dot?: boolean;
}) {
  const c = useToneColors(tone);
  const { fonts } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: c.bg,
      }}
    >
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.fg }} /> : null}
      {icon ? <Ionicons name={icon} size={12} color={c.fg} /> : null}
      <Text variant="caption" style={{ color: c.fg, fontFamily: fonts.semibold }}>
        {label}
      </Text>
    </View>
  );
}
