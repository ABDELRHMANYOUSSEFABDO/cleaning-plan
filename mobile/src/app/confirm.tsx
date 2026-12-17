import Ionicons from '@expo/vector-icons/Ionicons';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, errorMessage } from '@/core/api/client';
import type { ChecklistItem, Scan } from '@/core/api/types';
import { fmtTime } from '@/core/format';
import { queryClient, queryKeys } from '@/core/query';
import { scanQueue, uploadPhoto, useScanQueue } from '@/features/offline/queue';
import { scanDraft } from '@/features/scan/draft';
import { useI18n } from '@/i18n/I18nProvider';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Banner, Button, Text } from '@/ui';

export default function ConfirmScreen() {
  const s = useStyles();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t: tr } = useI18n();
  const queue = useScanQueue();
  const [draft] = useState(scanDraft.get);
  const [items, setItems] = useState<ChecklistItem[]>(() => draft?.room.checklist.map((label) => ({ label, done: false })) ?? []);
  const [photo, setPhoto] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!draft) {
    router.replace('/');
    return null;
  }
  const { room } = draft;

  const takePhoto = async () => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsEditing: false };
    let result: ImagePicker.ImagePickerResult;
    if (Platform.OS === 'web') {
      result = await ImagePicker.launchImageLibraryAsync(opts);
    } else {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
      result = await ImagePicker.launchCameraAsync(opts);
    }
    if (result.canceled || !result.assets[0]) return;
    // 1280 px JPEG is plenty as proof and keeps uploads small on mobile data.
    const small = await manipulateAsync(result.assets[0].uri, [{ resize: { width: 1280 } }], { compress: 0.72, format: SaveFormat.JPEG });
    setPhoto(small.uri);
  };

  const confirm = async () => {
    setSaving(true);
    setError(null);
    const payload = {
      scanId: draft.scanId,
      qr: draft.qr,
      scannedAt: draft.scannedAt,
      checklist: items,
      note: note.trim() || null,
    };
    const goDone = (synced: boolean, photoState: 'none' | 'uploading' | 'uploaded' | 'queued') => {
      scanDraft.setOutcome({ scanId: draft.scanId, roomName: room.name, floor: room.floor, scannedAt: draft.scannedAt, synced, photo: photoState });
      scanDraft.clear();
      router.replace('/done');
    };
    const queueIt = async () => {
      await scanQueue.enqueue({ ...payload, roomId: room.id, roomName: room.name, floor: room.floor, photoUri: photo });
      goDone(false, photo ? 'queued' : 'none');
    };

    if (!queue.online) {
      await queueIt();
      return;
    }
    try {
      await api.post<Scan>('/scans', { body: payload });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
      void queryClient.invalidateQueries({ queryKey: queryKeys.history });
      if (photo) {
        goDone(true, 'uploading');
        uploadPhoto(draft.scanId, photo)
          .then(() => scanDraft.setOutcome({ ...scanDraft.outcome()!, photo: 'uploaded' }))
          .catch(() => scanQueue.queuePhoto(draft.scanId, photo).then(() => scanDraft.setOutcome({ ...scanDraft.outcome()!, photo: 'queued' })));
      } else {
        goDone(true, 'none');
      }
    } catch (e) {
      // No signal (or the request timed out): keep the scan safely on the phone. The same scanId makes a retry harmless.
      if (e instanceof ApiError && (e.isNetwork || e.status >= 500)) await queueIt();
      else {
        setError(errorMessage(e));
        setSaving(false);
      }
    }
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.top, { paddingTop: insets.top + t.spacing.sm }]}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel={tr('close')} style={s.close}>
          <Ionicons name="close" size={24} color={t.colors.text} />
        </Pressable>
        <Text variant="heading">{tr('confirmTitle')}</Text>
        <View style={s.close} />
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.roomCard}>
          <View style={s.roomIcon}>
            <Ionicons name="qr-code" size={22} color={t.colors.onAccent} />
          </View>
          <View style={s.flex}>
            <Text variant="overline" color="textMuted">
              {tr('floorN', { n: room.floor })}
              {room.area ? ` · ${room.area}` : ''}
            </Text>
            <Text variant="title">{room.name}</Text>
            <Text variant="mono" color="accentText">
              {tr('scannedAt', { time: fmtTime(draft.scannedAt) })}
            </Text>
          </View>
        </View>

        {!queue.online ? <Banner tone="warning" title={tr('offlineBanner')} /> : null}
        {error ? <Banner tone="danger" title={error} /> : null}

        {items.length > 0 ? (
          <View style={s.block}>
            <Text variant="overline" color="textMuted">
              {tr('optionalChecklist')}
            </Text>
            {items.map((item, i) => (
              <Pressable
                key={item.label}
                onPress={() => setItems((all) => all.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                style={s.check}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.done }}
              >
                <View style={[s.box, item.done && s.boxOn]}>
                  {item.done ? <Ionicons name="checkmark" size={16} color={t.colors.onAccent} /> : null}
                </View>
                <Text style={[s.flex, item.done && { color: t.colors.textMuted }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={s.block}>
          <View style={s.row}>
            <View style={s.flex}>
              <Text variant="overline" color="textMuted">
                {tr('proofPhoto')}
              </Text>
              <Text variant="caption" color="textSubtle">
                {tr('photoOptional')}
              </Text>
            </View>
            {photo ? (
              <Pressable onPress={() => setPhoto(null)} hitSlop={8}>
                <Text variant="label" color="danger">
                  {tr('removePhoto')}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {photo ? (
            <Pressable onPress={takePhoto} accessibilityLabel={tr('retakePhoto')}>
              <Image source={{ uri: photo }} style={s.photo} resizeMode="cover" />
            </Pressable>
          ) : (
            <Pressable onPress={takePhoto} style={s.addPhoto} accessibilityRole="button">
              <Ionicons name="camera-outline" size={22} color={t.colors.textMuted} />
              <Text variant="label" color="textMuted">
                {tr('addPhoto')}
              </Text>
            </Pressable>
          )}
        </View>

        <View style={s.block}>
          <Text variant="overline" color="textMuted">
            {tr('noteLabel')}
          </Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={tr('notePlaceholder')}
            placeholderTextColor={t.colors.textSubtle}
            multiline
            maxLength={500}
            style={s.note}
          />
        </View>
      </ScrollView>
      <View style={[s.footer, { paddingBottom: insets.bottom + t.spacing.lg }]}>
        <Button label={tr('confirmCleaning')} icon="checkmark-circle" variant="accent" size="lg" fullWidth loading={saving} onPress={confirm} />
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: t.spacing.lg, paddingBottom: t.spacing.sm },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  content: { padding: t.spacing.xl, gap: t.spacing.lg, paddingBottom: t.spacing.xxxl },
  roomCard: { flexDirection: 'row', gap: t.spacing.md, alignItems: 'center' },
  roomIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: t.colors.accent, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  block: { gap: t.spacing.sm, backgroundColor: t.colors.surface, borderRadius: t.radius.lg, padding: t.spacing.lg, borderWidth: 1, borderColor: t.colors.border },
  check: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, paddingVertical: 6 },
  box: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: t.colors.border, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: t.colors.accent, borderColor: t.colors.accent },
  addPhoto: {
    height: 96,
    borderRadius: t.radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: t.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  photo: { height: 180, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted },
  note: { minHeight: 70, color: t.colors.text, fontFamily: t.fonts.regular, fontSize: 15, textAlignVertical: 'top' },
  footer: { paddingHorizontal: t.spacing.xl, paddingTop: t.spacing.md, borderTopWidth: 1, borderTopColor: t.colors.border, backgroundColor: t.colors.surface },
}));
