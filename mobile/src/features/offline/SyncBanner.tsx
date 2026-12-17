import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Text } from '@/ui';
import { pendingCount, syncNow, useScanQueue } from './queue';

/** Shows only when it matters: offline, or scans waiting to sync. */
export function SyncBanner() {
  const q = useScanQueue();
  const s = useStyles();
  const t = useTheme();
  const { t: tr } = useI18n();
  const pending = pendingCount(q);
  if (q.online && pending === 0 && q.photos.length === 0) return null;

  const offline = !q.online;
  const fg = offline ? t.colors.warning : t.colors.info;
  const bg = offline ? t.colors.warningMuted : t.colors.infoMuted;
  const label = offline
    ? tr('offlineBanner')
    : q.syncing
      ? tr('syncing')
      : pending === 1
        ? tr('pendingOne')
        : tr('pendingSync', { count: pending || q.photos.length });

  return (
    <View style={[s.wrap, { backgroundColor: bg }]} accessibilityLiveRegion="polite">
      <Ionicons name={offline ? 'cloud-offline-outline' : 'cloud-upload-outline'} size={18} color={fg} />
      <View style={s.flex}>
        <Text variant="label" style={{ color: fg }}>
          {label}
        </Text>
        {offline && pending > 0 ? (
          <Text variant="caption" style={{ color: fg }}>
            {pending === 1 ? tr('pendingOne') : tr('pendingSync', { count: pending })}
          </Text>
        ) : null}
      </View>
      {q.syncing ? (
        <ActivityIndicator size="small" color={fg} />
      ) : !offline ? (
        <Pressable onPress={() => void syncNow()} hitSlop={8} accessibilityRole="button">
          <Text variant="label" style={{ color: fg, textDecorationLine: 'underline' }}>
            {tr('syncNow')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm + 2, borderRadius: t.radius.md },
  flex: { flex: 1 },
}));
