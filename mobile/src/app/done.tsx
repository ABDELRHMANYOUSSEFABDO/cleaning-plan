import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { fmtTime, shortId } from '@/core/format';
import { scanQueue, useScanQueue } from '@/features/offline/queue';
import { scanDraft, type ScanOutcome } from '@/features/scan/draft';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Badge, Button, Text } from '@/ui';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const R = 58;
const LEN = 2 * Math.PI * R;

export default function DoneScreen() {
  const s = useStyles();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t: tr } = useI18n();
  const queue = useScanQueue();
  const [outcome, setOutcome] = useState<ScanOutcome | null>(scanDraft.outcome);
  const draw = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0.6)).current;

  // Photo upload continues in the background; reflect its progress.
  useEffect(() => {
    const id = setInterval(() => setOutcome(scanDraft.outcome()), 400);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(draw, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
    ]).start();
  }, [draw, pop]);

  if (!outcome) {
    router.replace('/');
    return null;
  }

  // An offline scan flips to "synced" here as soon as the queue drains.
  const stillQueued = scanQueue.getState().items.some((i) => i.scanId === outcome.scanId);
  const synced = outcome.synced || (!stillQueued && queue.lastSyncedAt !== null);
  const colour = synced ? t.colors.accent : t.colors.warning;
  const offset = draw.interpolate({ inputRange: [0, 1], outputRange: [LEN, 0] });

  const photoLine =
    outcome.photo === 'uploading'
      ? tr('photoUploading')
      : outcome.photo === 'uploaded'
        ? tr('photoUploaded')
        : outcome.photo === 'queued'
          ? tr('photoFailed')
          : null;

  return (
    <View style={[s.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 20 }]}>
      <View style={s.center}>
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <Svg width={148} height={148} viewBox="0 0 148 148">
            <Circle cx={74} cy={74} r={R} stroke={t.colors.surfaceMuted} strokeWidth={10} fill="none" />
            <AnimatedCircle
              cx={74}
              cy={74}
              r={R}
              stroke={colour}
              strokeWidth={10}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${LEN} ${LEN}`}
              strokeDashoffset={offset}
              transform="rotate(-90 74 74)"
            />
          </Svg>
          <View style={s.iconWrap}>
            <Ionicons name={synced ? 'checkmark' : 'cloud-offline-outline'} size={58} color={colour} />
          </View>
        </Animated.View>

        <Text variant="title" align="center" style={s.title}>
          {synced ? tr('doneTitle') : tr('doneOfflineTitle')}
        </Text>
        <Text variant="bodyStrong" align="center">
          {tr('doneBody', { room: `${outcome.roomName} · ${tr('floorShort', { n: outcome.floor })}`, time: fmtTime(outcome.scannedAt) })}
        </Text>
        {!synced ? (
          <Text color="textMuted" align="center" style={s.body}>
            {tr('doneOfflineBody')}
          </Text>
        ) : null}

        <View style={s.receipt}>
          <Text variant="mono" color="textMuted">
            {tr('proofId', { id: shortId(outcome.scanId) })}
          </Text>
          <Badge label={synced ? tr('synced') : tr('pendingBadge')} tone={synced ? 'success' : 'warning'} icon={synced ? 'cloud-done-outline' : 'cloud-upload-outline'} />
        </View>
        {photoLine ? (
          <Text variant="caption" color="textMuted">
            {photoLine}
          </Text>
        ) : null}
      </View>

      <View style={s.actions}>
        <Button label={tr('scanAnother')} icon="scan" variant="primary" size="lg" fullWidth onPress={() => router.replace('/scan')} />
        <Button label={tr('backToRooms')} variant="ghost" fullWidth onPress={() => router.replace('/')} />
      </View>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background, paddingHorizontal: t.spacing.xl, justifyContent: 'space-between' },
  center: { alignItems: 'center', gap: t.spacing.sm },
  iconWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: t.spacing.xl },
  body: { maxWidth: 320 },
  receipt: {
    marginTop: t.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.md,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: t.colors.border,
  },
  actions: { gap: t.spacing.sm },
}));
