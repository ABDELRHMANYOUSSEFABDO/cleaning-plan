import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { Image, RefreshControl, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/core/api/client';
import type { Scan } from '@/core/api/types';
import { dayKey, fmtShortDay, fmtTime, shortId } from '@/core/format';
import { useMyScans } from '@/features/history/api';
import { scanQueue, syncNow, useScanQueue, type QueuedScan } from '@/features/offline/queue';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Badge, Button, EmptyState, ErrorState, Skeleton, Text } from '@/ui';

type Row = { kind: 'queued'; item: QueuedScan } | { kind: 'scan'; item: Scan };

export default function HistoryScreen() {
  const s = useStyles();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { t: tr } = useI18n();
  const query = useMyScans();
  const queue = useScanQueue();

  const sections = useMemo(() => {
    const out: { key: string; title: string; data: Row[] }[] = [];
    if (queue.items.length > 0) {
      out.push({ key: 'queue', title: tr('offlineQueue'), data: queue.items.map((item) => ({ kind: 'queued' as const, item })) });
    }
    const queued = new Set(queue.items.map((q) => q.scanId));
    for (const scan of query.data?.pages.flatMap((p) => p.items) ?? []) {
      if (queued.has(scan.id)) continue;
      const k = dayKey(scan.scannedAt);
      let sec = out.find((x) => x.key === k);
      if (!sec) {
        sec = { key: k, title: fmtShortDay(scan.scannedAt), data: [] };
        out.push(sec);
      }
      sec.data.push({ kind: 'scan', item: scan });
    }
    return out;
  }, [query.data, queue.items, tr]);

  const renderRow = ({ item: row }: { item: Row }) => {
    if (row.kind === 'queued') {
      const q = row.item;
      const rejected = q.state === 'rejected';
      return (
        <View style={[s.row, s.queued]}>
          <Text variant="monoStrong" style={s.time}>
            {fmtTime(q.scannedAt)}
          </Text>
          <View style={s.flex}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {q.roomName}
            </Text>
            <Text variant="caption" color={rejected ? 'danger' : 'textMuted'} numberOfLines={2}>
              {rejected ? q.error?.message : `${tr('floorN', { n: q.floor })} · ${shortId(q.scanId)}`}
            </Text>
          </View>
          {rejected ? (
            <Badge label={tr('rejectedBadge')} tone="danger" icon="close-circle-outline" />
          ) : (
            <Badge label={tr('pendingBadge')} tone="warning" icon="cloud-upload-outline" />
          )}
          {rejected ? (
            <Ionicons name="trash-outline" size={18} color={t.colors.textSubtle} onPress={() => void scanQueue.dismiss(q.scanId)} />
          ) : null}
        </View>
      );
    }
    const scan = row.item;
    const done = scan.checklist.filter((c) => c.done).length;
    return (
      <View style={s.row}>
        <Text variant="monoStrong" style={s.time}>
          {fmtTime(scan.scannedAt)}
        </Text>
        <View style={s.flex}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {scan.roomName}
          </Text>
          <View style={s.meta}>
            <Text variant="caption" color="textMuted">
              {tr('floorN', { n: scan.floor })}
            </Text>
            {scan.checklist.length > 0 ? (
              <Text variant="caption" color="textMuted">
                · {done}/{scan.checklist.length}
              </Text>
            ) : null}
            {scan.source === 'offline' ? (
              <View style={s.tag}>
                <Ionicons name="cloud-offline-outline" size={12} color={t.colors.info} />
                <Text variant="caption" color="info">
                  {tr('offlineSource')}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        {scan.photoUrl ? <Image source={{ uri: scan.photoUrl }} style={s.thumb} /> : <Ionicons name="checkmark-circle" size={22} color={t.colors.accent} />}
      </View>
    );
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <SectionList
        sections={sections}
        keyExtractor={(row) => (row.kind === 'queued' ? `q-${row.item.scanId}` : row.item.id)}
        renderItem={renderRow}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text variant="overline" color={section.key === 'queue' ? 'warning' : 'textMuted'} style={s.section}>
            {section.title}
          </Text>
        )}
        ListHeaderComponent={
          <View style={s.header}>
            <Text variant="title">{tr('historyTitle')}</Text>
            <Text color="textMuted">{tr('historySubtitle')}</Text>
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <View style={s.skeletons}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} height={58} radius={t.radius.md} />
              ))}
            </View>
          ) : query.isError ? (
            <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isFetching} />
          ) : (
            <EmptyState icon="sparkles-outline" title={tr('noHistoryTitle')} message={tr('noHistoryBody')} />
          )
        }
        ListFooterComponent={
          query.hasNextPage ? (
            <Button label={tr('loadMore')} variant="ghost" loading={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} />
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={s.sep} />}
        contentContainerStyle={s.list}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={async () => {
              await syncNow();
              await query.refetch();
            }}
            tintColor={t.colors.textMuted}
          />
        }
      />
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  list: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.xxxl * 2 },
  header: { paddingTop: t.spacing.lg, paddingBottom: t.spacing.sm, gap: 2 },
  section: { marginTop: t.spacing.xl, marginBottom: t.spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.md,
    paddingHorizontal: t.spacing.lg,
    paddingVertical: t.spacing.md,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  queued: { borderStyle: 'dashed', borderColor: t.colors.warning },
  time: { width: 52 },
  flex: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  thumb: { width: 40, height: 40, borderRadius: 10, backgroundColor: t.colors.surfaceMuted },
  sep: { height: t.spacing.sm },
  skeletons: { gap: t.spacing.sm, marginTop: t.spacing.xl },
}));
