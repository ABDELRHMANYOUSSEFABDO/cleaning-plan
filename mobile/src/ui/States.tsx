import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { Button } from './Button';
import { Text } from './Text';

type IconName = ComponentProps<typeof Ionicons>['name'];

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const t = useTheme();
  const s = useStyles();
  return (
    <View style={s.wrap} accessibilityRole="summary">
      <View style={[s.iconWrap, { backgroundColor: t.colors.accentMuted }]}>
        <Ionicons name={icon} size={30} color={t.colors.accentText} />
      </View>
      <Text variant="heading" align="center">
        {title}
      </Text>
      {message ? (
        <Text color="textMuted" align="center" style={s.message}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" size="md" fullWidth={false} style={s.action} />
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry, retrying }: { message: string; onRetry?: () => void; retrying?: boolean }) {
  const t = useTheme();
  const { t: tr } = useI18n();
  const s = useStyles();
  return (
    <View style={s.wrap} accessibilityRole="alert">
      <View style={[s.iconWrap, { backgroundColor: t.colors.dangerMuted }]}>
        <Ionicons name="cloud-offline-outline" size={30} color={t.colors.danger} />
      </View>
      <Text variant="heading" align="center">
        {tr('somethingWrong')}
      </Text>
      <Text color="textMuted" align="center" style={s.message}>
        {message}
      </Text>
      {onRetry ? (
        <Button
          label={tr('tryAgain')}
          icon="refresh"
          onPress={onRetry}
          loading={retrying}
          variant="secondary"
          size="md"
          fullWidth={false}
          style={s.action}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: t.spacing.xxxl * 1.5, paddingHorizontal: t.spacing.xxl },
  iconWrap: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: t.spacing.lg },
  message: { marginTop: t.spacing.xs, maxWidth: 300 },
  action: { marginTop: t.spacing.xl },
}));
