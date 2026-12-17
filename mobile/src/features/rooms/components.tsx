import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Occurrence, RoomStatus } from '@/core/api/types';
import { fmtDuration, fmtTime } from '@/core/format';
import { useI18n } from '@/i18n/I18nProvider';
import type { StringKey } from '@/i18n/strings';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Badge, Text, useToneColors, type Tone } from '@/ui';
import type { RoomView } from './api';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const STATUS: Record<RoomStatus, { tone: Tone; icon: IconName; label: StringKey }> = {
  overdue: { tone: 'danger', icon: 'alert', label: 'sOverdue' },
  due: { tone: 'warning', icon: 'sparkles-outline', label: 'sDue' },
  upcoming: { tone: 'info', icon: 'time-outline', label: 'sUpcoming' },
  done: { tone: 'success', icon: 'checkmark', label: 'sDone' },
  off: { tone: 'neutral', icon: 'moon-outline', label: 'sOff' },
};

/** "closes in 42m" / "opens in 1h 05m" / "cleaned at 09:12" — the one line that matters for this room now. */
export function useWindowLine(room: RoomView, now: number) {
  const { t } = useI18n();
  if (room.pendingSync && room.pendingAt) return t('cleanedAt', { time: fmtTime(room.pendingAt) });
  const done = room.today.filter((o) => o.scan).at(-1);
  if (room.status === 'done' && done?.scan) return t('cleanedAt', { time: fmtTime(done.scan.scannedAt) });
  if (!room.window) return '';
  const start = Date.parse(room.window.start);
  const end = Date.parse(room.window.end);
  if (now < start) return t('opensIn', { time: fmtDuration(start - now) });
  if (now < end) return t('closesIn', { time: fmtDuration(end - now) });
  return t('closedAgo', { time: fmtDuration(now - end) });
}

/**
 * Today's plan as one strip: every window is a segment, coloured by its state.
 * Reads like a progress bar and a timeline at once.
 */
export function DayStrip({ occurrences }: { occurrences: (Occurrence & { pending?: boolean })[] }) {
  const t = useTheme();
  const colour = (o: Occurrence & { pending?: boolean }) =>
    o.status === 'done' || o.pending
      ? t.colors.accent
      : o.status === 'overdue' || o.status === 'missed'
        ? t.colors.danger
        : o.status === 'due'
          ? t.colors.warning
          : t.colors.border;
  return (
    <View style={stripStyles.row} accessibilityRole="progressbar">
      {occurrences.map((o) => (
        <View key={`${o.scheduleId}-${o.start}`} style={[stripStyles.seg, { backgroundColor: colour(o), opacity: o.pending ? 0.55 : 1 }]} />
      ))}
    </View>
  );
}
const stripStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3, height: 8 },
  seg: { flex: 1, borderRadius: 3 },
});

export const RoomCard = memo(function RoomCard({ room, now, onPress }: { room: RoomView; now: number; onPress: () => void }) {
  const s = useStyles();
  const t = useTheme();
  const { t: tr } = useI18n();
  const meta = STATUS[room.status];
  const tone = useToneColors(meta.tone);
  const line = useWindowLine(room, now);

  const open = room.window && room.status !== 'done' ? room.window : null;
  const progress = open
    ? Math.min(1, Math.max(0, (now - Date.parse(open.start)) / (Date.parse(open.end) - Date.parse(open.start))))
    : 0;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${room.name}, ${tr('floorN', { n: room.floor })}, ${tr(meta.label)}`}
      style={({ pressed }) => [s.card, pressed && s.pressed, room.status === 'overdue' && { borderColor: t.colors.danger }]}
    >
      <View style={[s.icon, { backgroundColor: tone.bg }]}>
        <Ionicons name={meta.icon} size={20} color={tone.fg} />
      </View>
      <View style={s.body}>
        <View style={s.titleRow}>
          <Text variant="heading" numberOfLines={1} style={s.name}>
            {room.name}
          </Text>
          {room.window ? (
            <Text variant="mono" color="textMuted" style={s.window}>
              {fmtTime(room.window.start)}–{fmtTime(room.window.end)}
            </Text>
          ) : null}
        </View>
        <View style={s.metaRow}>
          <Text variant="caption" color="textMuted" numberOfLines={1} style={s.flex}>
            {tr('floorN', { n: room.floor })}
            {room.area ? ` · ${room.area}` : ''}
          </Text>
          {room.pendingSync ? (
            <Badge label={tr('pendingBadge')} tone="warning" icon="cloud-upload-outline" />
          ) : (
            <Text variant="label" style={{ color: room.status === 'off' ? t.colors.textSubtle : tone.fg }}>
              {line}
            </Text>
          )}
        </View>
        {open ? (
          <View style={s.track}>
            <View style={[s.fill, { width: `${progress * 100}%`, backgroundColor: tone.fg }]} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

const useStyles = makeStyles((t) => ({
  card: {
    flexDirection: 'row',
    gap: t.spacing.md,
    padding: t.spacing.lg,
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
    alignItems: 'center',
  },
  pressed: { backgroundColor: t.colors.surfaceMuted },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: t.spacing.sm },
  name: { flex: 1 },
  window: { fontSize: 13 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm },
  flex: { flex: 1 },
  track: { height: 3, borderRadius: 2, backgroundColor: t.colors.surfaceMuted, marginTop: 6, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
}));

