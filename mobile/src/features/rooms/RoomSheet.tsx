import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtTime } from '@/core/format';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Badge, Button, Text } from '@/ui';
import type { RoomView } from './api';
import { STATUS } from './components';

const OCC_TONE = { done: 'success', due: 'warning', overdue: 'danger', missed: 'danger', upcoming: 'info' } as const;
const OCC_LABEL = { done: 'sDone', due: 'sDue', overdue: 'sOverdue', missed: 'sOverdue', upcoming: 'sUpcoming' } as const;

export function RoomSheet({ room, onClose, onScan }: { room: RoomView | null; onClose: () => void; onScan: () => void }) {
  const s = useStyles();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { t: tr } = useI18n();
  return (
    <Modal visible={!!room} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel={tr('close')} />
      {room ? (
        <View style={[s.sheet, { paddingBottom: insets.bottom + t.spacing.lg }]}>
          <View style={s.grabber} />
          <View style={s.head}>
            <View style={s.flex}>
              <Text variant="overline" color="textMuted">
                {tr('floorN', { n: room.floor })}
                {room.area ? ` · ${room.area}` : ''}
              </Text>
              <Text variant="title">{room.name}</Text>
            </View>
            <Badge label={tr(STATUS[room.status].label)} tone={STATUS[room.status].tone} icon={STATUS[room.status].icon} />
          </View>
          <ScrollView contentContainerStyle={s.content}>
            {room.today.length > 0 ? (
              <View style={s.block}>
                <Text variant="overline" color="textMuted">
                  {tr('todaysWindows')}
                </Text>
                {room.today.map((o) => (
                  <View key={o.scheduleId + o.start} style={s.occ}>
                    <Text variant="monoStrong">
                      {fmtTime(o.start)}–{fmtTime(o.end)}
                    </Text>
                    <View style={s.flex} />
                    {o.scan ? (
                      <Text variant="caption" color="textMuted">
                        {tr('cleanedAt', { time: fmtTime(o.scan.scannedAt) })}
                        {o.late ? ` · ${tr('lateBadge')}` : ''}
                      </Text>
                    ) : null}
                    <Badge label={tr(OCC_LABEL[o.status])} tone={OCC_TONE[o.status]} />
                  </View>
                ))}
              </View>
            ) : null}
            {room.checklist.length > 0 ? (
              <View style={s.block}>
                <Text variant="overline" color="textMuted">
                  {tr('checklist')}
                </Text>
                {room.checklist.map((item) => (
                  <View key={item} style={s.check}>
                    <Ionicons name="ellipse-outline" size={16} color={t.colors.textSubtle} />
                    <Text>{item}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={s.hint}>
              <Ionicons name="qr-code-outline" size={18} color={t.colors.textMuted} />
              <Text variant="caption" color="textMuted" style={s.flex}>
                {tr('scanToCleanHint')}
              </Text>
            </View>
          </ScrollView>
          <Button label={tr('scanToClean')} icon="scan" variant="primary" size="lg" fullWidth onPress={onScan} />
        </View>
      ) : null}
    </Modal>
  );
}

const useStyles = makeStyles((t) => ({
  backdrop: { flex: 1, backgroundColor: t.colors.overlay },
  sheet: {
    backgroundColor: t.colors.background,
    borderTopLeftRadius: t.radius.xl,
    borderTopRightRadius: t.radius.xl,
    paddingHorizontal: t.spacing.xl,
    paddingTop: t.spacing.sm,
    maxHeight: '82%',
    gap: t.spacing.lg,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: t.colors.border },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.md },
  flex: { flex: 1 },
  content: { gap: t.spacing.lg },
  block: { gap: t.spacing.sm, backgroundColor: t.colors.surface, borderRadius: t.radius.lg, padding: t.spacing.lg, borderWidth: 1, borderColor: t.colors.border },
  occ: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, paddingVertical: 4 },
  check: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, paddingVertical: 3 },
  hint: { flexDirection: 'row', gap: t.spacing.sm, alignItems: 'flex-start' },
}));
