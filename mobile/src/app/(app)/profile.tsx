import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtTime } from '@/core/format';
import { useAuth } from '@/features/auth/AuthProvider';
import { enableOverdueAlerts, notificationsAllowed } from '@/features/notifications/alerts';
import { pendingCount, syncNow, useScanQueue } from '@/features/offline/queue';
import { useI18n, type Lang } from '@/i18n/I18nProvider';
import { makeStyles, useTheme, useThemeContext, type ThemePreference } from '@/theme/ThemeProvider';
import { Avatar, Badge, Button, SegmentedControl, Text } from '@/ui';

export default function ProfileScreen() {
  const s = useStyles();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const { t: tr, lang, setLang } = useI18n();
  const { preference, setPreference } = useThemeContext();
  const queue = useScanQueue();
  const pending = pendingCount(queue);
  const [alerts, setAlerts] = useState<boolean | null>(null);

  useEffect(() => {
    notificationsAllowed().then(setAlerts).catch(() => setAlerts(false));
  }, []);

  const confirmSignOut = () => {
    const body = pending > 0 ? tr('signOutPendingBody', { count: pending }) : tr('signOutBody');
    if (Platform.OS === 'web') {
      // eslint-disable-next-line no-alert
      if (globalThis.confirm?.(`${tr('signOutQ')}\n\n${body}`) ?? true) void signOut();
      return;
    }
    Alert.alert(tr('signOutQ'), body, [
      { text: tr('cancel'), style: 'cancel' },
      { text: tr('signOut'), style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  if (!user) return null;
  return (
    <ScrollView style={s.root} contentContainerStyle={[s.content, { paddingTop: insets.top + t.spacing.lg }]}>
      <View style={s.person}>
        <Avatar name={user.name} size={64} />
        <View style={s.flex}>
          <Text variant="title" numberOfLines={1}>
            {user.name}
          </Text>
          <Text color="textMuted" numberOfLines={1}>
            {user.email}
          </Text>
          <View style={s.badgeRow}>
            <Badge label={tr(user.role === 'admin' ? 'role_admin' : 'role_staff')} tone="accent" icon="sparkles-outline" />
          </View>
        </View>
      </View>

      <View style={s.card}>
        <View style={s.row}>
          <Ionicons name={queue.online ? 'cloud-done-outline' : 'cloud-offline-outline'} size={20} color={queue.online ? t.colors.accentText : t.colors.warning} />
          <View style={s.flex}>
            <Text variant="bodyStrong">{tr('offlineQueue')}</Text>
            <Text variant="caption" color="textMuted">
              {pending > 0 ? tr('pendingSync', { count: pending }) : tr('syncedAll')}
              {queue.lastSyncedAt ? ` · ${fmtTime(new Date(queue.lastSyncedAt))}` : ''}
            </Text>
          </View>
          {pending > 0 && queue.online ? <Button label={tr('syncNow')} variant="secondary" loading={queue.syncing} onPress={() => void syncNow()} /> : null}
        </View>
      </View>

      {Platform.OS !== 'web' ? (
        <View style={s.card}>
          <View style={s.row}>
            <Ionicons name="notifications-outline" size={20} color={t.colors.textMuted} />
            <View style={s.flex}>
              <Text variant="bodyStrong">{tr('notifications')}</Text>
              <Text variant="caption" color="textMuted">
                {alerts ? tr('notificationsOn') : tr('notificationsOff')}
              </Text>
            </View>
            {alerts === false ? (
              <Button label={tr('enable')} variant="secondary" onPress={() => void enableOverdueAlerts().then(setAlerts)} />
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={s.card}>
        <Text variant="overline" color="textMuted">
          {tr('language')}
        </Text>
        <SegmentedControl<Lang>
          options={[
            { value: 'en', label: 'English' },
            { value: 'ar', label: 'العربية' },
          ]}
          value={lang}
          onChange={setLang}
        />
        <Text variant="overline" color="textMuted" style={s.gap}>
          {tr('appearance')}
        </Text>
        <SegmentedControl<ThemePreference>
          options={[
            { value: 'system', label: tr('system') },
            { value: 'light', label: tr('light') },
            { value: 'dark', label: tr('dark') },
          ]}
          value={preference}
          onChange={setPreference}
        />
      </View>

      <Button label={tr('signOut')} icon="log-out-outline" variant="danger" fullWidth onPress={confirmSignOut} />
      <Text variant="caption" color="textSubtle" align="center">
        {tr('version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
      </Text>
    </ScrollView>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  content: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.xxxl * 2, gap: t.spacing.lg },
  person: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.lg, marginBottom: t.spacing.sm },
  flex: { flex: 1, gap: 2 },
  badgeRow: { flexDirection: 'row', marginTop: 6 },
  card: { backgroundColor: t.colors.surface, borderRadius: t.radius.lg, padding: t.spacing.lg, borderWidth: 1, borderColor: t.colors.border, gap: t.spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md },
  gap: { marginTop: t.spacing.md },
}));
