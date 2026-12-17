import Ionicons from '@expo/vector-icons/Ionicons';

import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { matchRoom, tokenFromQr, useMyRooms } from '@/features/rooms/api';
import { scanDraft } from '@/features/scan/draft';
import { useI18n } from '@/i18n/I18nProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Button, Text } from '@/ui';

const RETICLE = 248;

export default function ScanScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const { t: tr } = useI18n();
  const [permission, requestPermission] = useCameraPermissions();
  const rooms = useMyRooms();
  const [torch, setTorch] = useState(false);
  const [problem, setProblem] = useState<{ title: string; body?: string } | null>(null);
  const busy = useRef(false);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  // Leaving the tab releases the lock so the next visit can scan again.
  useEffect(() => {
    if (focused) busy.current = false;
    else setProblem(null);
  }, [focused]);

  const onScanned = useCallback(
    async ({ data }: BarcodeScanningResult) => {
      if (busy.current) return;
      busy.current = true;
      // The moment of the scan is the proof time — captured before anything else.
      const scannedAt = new Date().toISOString();
      const token = tokenFromQr(data);
      if (!token) {
        setProblem({ title: tr('notRoomQr') });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
        setTimeout(() => (busy.current = false), 1800);
        return;
      }
      const room = await matchRoom(rooms.data?.rooms ?? [], token);
      if (!room) {
        setProblem({ title: tr('unknownQr'), body: tr('unknownQrBody') });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
        setTimeout(() => (busy.current = false), 2500);
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setProblem(null);
      scanDraft.set({ scanId: randomUUID(), qr: `CPM1:${token}`, room, scannedAt });
      router.push('/confirm');
    },
    [rooms.data, router, tr],
  );

  const corner = t.colors.accent;
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });

  if (!permission) return <View style={styles.black} />;

  if (!permission.granted) {
    return (
      <View style={[styles.black, styles.center, { paddingTop: insets.top, paddingHorizontal: 32 }]}>
        <View style={[styles.permIcon, { backgroundColor: t.colors.accentMuted }]}>
          <Ionicons name="camera-outline" size={30} color={t.colors.accentText} />
        </View>
        <Text variant="title" align="center" style={styles.white}>
          {tr('cameraPermission')}
        </Text>
        <Text align="center" style={styles.dim}>
          {tr('cameraPermissionBody')}
        </Text>
        <Button
          label={permission.canAskAgain ? tr('allowCamera') : tr('openSettings')}
          variant="accent"
          size="lg"
          onPress={() => (permission.canAskAgain ? void requestPermission() : void Linking.openSettings())}
          style={styles.permButton}
        />
      </View>
    );
  }

  return (
    <View style={styles.black}>
      {focused ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          mirror={false}
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onScanned}
        />
      ) : null}

      {/* Dim everything outside the reticle; the reticle sits in the same row so they always line up. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[styles.shade, { flex: 1 }]} />
        <View style={styles.middleRow}>
          <View style={[styles.shade, { flex: 1 }]} />
          <View style={{ width: RETICLE, height: RETICLE }}>
            <Animated.View style={[styles.reticle, { transform: [{ scale }] }]}>
              <View style={[styles.corner, styles.tl, { borderColor: corner }]} />
              <View style={[styles.corner, styles.tr, { borderColor: corner }]} />
              <View style={[styles.corner, styles.bl, { borderColor: corner }]} />
              <View style={[styles.corner, styles.br, { borderColor: corner }]} />
            </Animated.View>
          </View>
          <View style={[styles.shade, { flex: 1 }]} />
        </View>
        <View style={[styles.shade, { flex: 1.25 }]} />
      </View>

      <View style={[styles.top, { paddingTop: insets.top + 16 }]} pointerEvents="none">
        <Text variant="overline" style={styles.dim}>
          {tr('tabScan')}
        </Text>
        <Text variant="title" style={styles.white}>
          {tr('scanTitle')}
        </Text>
        <Text style={styles.dim}>{tr('scanHint')}</Text>
      </View>

      <View style={[styles.bottom, { paddingBottom: 24 }]}>
        {problem ? (
          <View style={[styles.problem, { backgroundColor: t.colors.dangerMuted }]} accessibilityLiveRegion="assertive">
            <Ionicons name="alert-circle" size={20} color={t.colors.danger} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" style={{ color: t.colors.danger }}>
                {problem.title}
              </Text>
              {problem.body ? (
                <Text variant="caption" style={{ color: t.colors.danger }}>
                  {problem.body}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
        {Platform.OS !== 'web' ? (
          <Pressable
            onPress={() => setTorch((v) => !v)}
            style={[styles.torch, torch && { backgroundColor: t.colors.accent }]}
            accessibilityRole="switch"
            accessibilityState={{ checked: torch }}
            accessibilityLabel={tr('torch')}
          >
            <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={22} color={torch ? t.colors.onAccent : '#fff'} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const C = 34;
const W = 5;
const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  white: { color: '#fff' },
  dim: { color: 'rgba(255,255,255,0.72)' },
  shade: { backgroundColor: 'rgba(0,0,0,0.55)' },
  middleRow: { flexDirection: 'row', height: RETICLE },
  reticle: { position: 'absolute', top: -6, left: -6, width: RETICLE + 12, height: RETICLE + 12 },
  corner: { position: 'absolute', width: C, height: C },
  tl: { top: 0, left: 0, borderTopWidth: W, borderLeftWidth: W, borderTopLeftRadius: 18 },
  tr: { top: 0, right: 0, borderTopWidth: W, borderRightWidth: W, borderTopRightRadius: 18 },
  bl: { bottom: 0, left: 0, borderBottomWidth: W, borderLeftWidth: W, borderBottomLeftRadius: 18 },
  br: { bottom: 0, right: 0, borderBottomWidth: W, borderRightWidth: W, borderBottomRightRadius: 18 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 24, gap: 4 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: 16, paddingHorizontal: 20 },
  problem: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 16, alignSelf: 'stretch', alignItems: 'flex-start' },
  torch: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  permIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  permButton: { marginTop: 24, alignSelf: 'stretch' },
});
