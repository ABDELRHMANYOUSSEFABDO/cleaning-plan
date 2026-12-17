import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/core/api/client';
import { fmtDay } from '@/core/format';
import { useAuth } from '@/features/auth/AuthProvider';
import { SyncBanner } from '@/features/offline/SyncBanner';
import { syncNow } from '@/features/offline/queue';
import { useMyRooms, useRoomsWithQueue, type RoomView } from '@/features/rooms/api';
import { DayStrip, RoomCard } from '@/features/rooms/components';
import { RoomSheet } from '@/features/rooms/RoomSheet';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { EmptyState, ErrorState, Skeleton, Text } from '@/ui';

type Filter = 'all' | 'due' | 'overdue' | 'done';

/** Re-render every 30 s so "closes in …" and window bars stay honest. */
function useNow(interval = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(id);
  }, [interval]);
  return now;
}

export default function RoomsScreen() {
  const s = useStyles();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t: tr } = useI18n();
  const { user } = useAuth();
  const now = useNow();
  const query = useMyRooms();
  const rooms = useRoomsWithQueue(query.data?.rooms);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [floor, setFloor] = useState<number | null>(null);
  const [open, setOpen] = useState<RoomView | null>(null);

  const today = useMemo(() => (rooms ?? []).filter((r) => r.status !== 'off'), [rooms]);
  const floors = useMemo(() => [...new Set((rooms ?? []).map((r) => r.floor))].sort((a, b) => a - b), [rooms]);
  const occurrences = useMemo(
    () =>
      (rooms ?? [])
        .flatMap((r) => r.today.map((o) => ({ ...o, pending: r.pendingSync && !o.scan })))
        .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
    [rooms],
  );
  const doneCount = occurrences.filter((o) => o.status === 'done' || o.pending).length;

  const counts = useMemo(() => {
    const c = { all: today.length, due: 0, overdue: 0, done: 0 };
    for (const r of today) {
      if (r.status === 'due' || r.status === 'upcoming') c.due++;
      else if (r.status === 'overdue') c.overdue++;
      else if (r.status === 'done') c.done++;
    }
    return c;
  }, [today]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rooms ?? []).filter((r) => {
      if (filter === 'all' && r.status === 'off' && !q) return false;
      if (filter === 'due' && r.status !== 'due' && r.status !== 'upcoming') return false;
      if (filter !== 'all' && filter !== 'due' && r.status !== filter) return false;
      if (floor !== null && r.floor !== floor) return false;
      return !q || r.name.toLowerCase().includes(q) || r.area.toLowerCase().includes(q) || String(r.floor) === q;
    });
  }, [rooms, search, filter, floor]);

  const refresh = async () => {
    await syncNow();
    await query.refetch();
  };

  const header = (
    <View style={s.header}>
      <View style={s.hello}>
        <View style={s.flex}>
          <Text variant="overline" color="textMuted">
            {tr('today')} · {fmtDay(new Date(now))}
          </Text>
          <Text variant="title">{tr('greeting', { name: user?.name.split(' ')[0] ?? '' })}</Text>
        </View>
      </View>

      {rooms ? (
        occurrences.length > 0 ? (
          <View style={s.progress}>
            <View style={s.progressText}>
              <Text variant="monoStrong" style={s.bigNumber}>
                {doneCount}
                <Text variant="mono" color="textSubtle">
                  /{occurrences.length}
                </Text>
              </Text>
              <Text variant="label" color="textMuted" style={s.flex}>
                {doneCount === occurrences.length ? tr('allClear') : tr('progressDone', { done: doneCount, total: occurrences.length })}
              </Text>
            </View>
            <DayStrip occurrences={occurrences} />
          </View>
        ) : null
      ) : (
        <Skeleton height={72} radius={t.radius.lg} />
      )}

      <SyncBanner />

      <View style={s.search}>
        <Ionicons name="search" size={18} color={t.colors.textSubtle} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={tr('searchRooms')}
          placeholderTextColor={t.colors.textSubtle}
          style={s.searchInput}
          returnKeyType="search"
          accessibilityLabel={tr('searchRooms')}
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityLabel={tr('close')}>
            <Ionicons name="close-circle" size={18} color={t.colors.textSubtle} />
          </Pressable>
        ) : null}
      </View>

      <View style={s.tabs} accessibilityRole="tablist">
        {(['all', 'due', 'overdue', 'done'] as const).map((f) => {
          const active = filter === f;
          const label = { all: tr('fAll'), due: tr('fDue'), overdue: tr('fOverdue'), done: tr('fDone') }[f];
          return (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              style={[s.tab, active && s.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text variant="label" style={{ color: active ? t.colors.onPrimary : t.colors.textMuted }}>
                {label}
              </Text>
              {rooms ? (
                <Text
                  variant="caption"
                  style={[s.count, { color: active ? t.colors.onPrimary : f === 'overdue' && counts.overdue ? t.colors.danger : t.colors.textSubtle }]}
                >
                  {counts[f]}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {floors.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {[null, ...floors].map((f) => {
            const active = floor === f;
            return (
              <Pressable key={String(f)} onPress={() => setFloor(f)} style={[s.chip, active && s.chipActive]} accessibilityRole="button">
                <Text variant="label" style={{ color: active ? t.colors.accentText : t.colors.textMuted }}>
                  {f === null ? tr('allFloors') : tr('floorN', { n: f })}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );

  let empty = null;
  if (query.isPending) {
    empty = (
      <View style={s.skeletons}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} height={82} radius={t.radius.lg} />
        ))}
      </View>
    );
  } else if (query.isError && !rooms) {
    empty = <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isFetching} />;
  } else if ((rooms ?? []).length === 0) {
    empty = <EmptyState icon="business-outline" title={tr('noRoomsTitle')} message={tr('noRoomsBody')} />;
  } else {
    empty = <EmptyState icon="filter-outline" title={tr('noMatchTitle')} message={tr('noMatchBody')} />;
  }

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <FlatList
        data={query.isPending ? [] : visible}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => <RoomCard room={item} now={now} onPress={() => setOpen(item)} />}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={s.list}
        ItemSeparatorComponent={() => <View style={s.sep} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={t.colors.textMuted} colors={[t.colors.accent]} />
        }
      />
      <RoomSheet
        room={open}
        onClose={() => setOpen(null)}
        onScan={() => {
          setOpen(null);
          router.navigate('/scan');
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  list: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.xxxl * 2 },
  header: { gap: t.spacing.lg, paddingTop: t.spacing.lg, paddingBottom: t.spacing.lg },
  hello: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  progress: {
    gap: t.spacing.md,
    padding: t.spacing.lg,
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  progressText: { flexDirection: 'row', alignItems: 'baseline', gap: t.spacing.md },
  bigNumber: { fontSize: 30, lineHeight: 34, letterSpacing: -1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.sm,
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border,
    paddingHorizontal: t.spacing.md,
    height: 46,
  },
  searchInput: { flex: 1, color: t.colors.text, fontFamily: t.fonts.regular, fontSize: 15, height: 44 },
  tabs: { flexDirection: 'row', backgroundColor: t.colors.surfaceMuted, borderRadius: t.radius.md, padding: 3, gap: 3 },
  tab: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: t.radius.sm + 2 },
  tabActive: { backgroundColor: t.colors.primary },
  count: { fontFamily: t.fonts.monoBold },
  chips: { gap: t.spacing.sm },
  chip: { paddingHorizontal: t.spacing.md, paddingVertical: 7, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.colors.border },
  chipActive: { borderColor: t.colors.accent, backgroundColor: t.colors.accentMuted },
  sep: { height: t.spacing.sm + 2 },
  skeletons: { gap: t.spacing.sm + 2 },
}));
