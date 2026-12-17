import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '@/core/api/client';
import type { MyRoom } from '@/core/api/types';
import { translate } from '@/i18n/I18nProvider';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const TAG = 'overdue:';

export async function notificationsAllowed(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const { granted } = await Notifications.getPermissionsAsync();
  return granted;
}

/**
 * Overdue alerts, two layers:
 * 1. Server push (Expo) — the API's overdue job notifies the assignee once per missed window,
 *    even if the app was never opened today.
 * 2. Local schedule — every still-open window gets a local notification at its end time, so
 *    alerts also work fully offline. Rescheduled whenever the room list refreshes.
 */
export async function enableOverdueAlerts(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('overdue', { name: 'Overdue rooms', importance: Notifications.AndroidImportance.HIGH });
  }
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.put('/auth/me/push-token', { body: { token: data } });
  } catch {
    // No EAS project id (e.g. Expo Go / local build): local alerts still work.
  }
  return true;
}

export async function scheduleOverdueAlerts(rooms: readonly MyRoom[]) {
  if (!(await notificationsAllowed())) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.identifier.startsWith(TAG)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  const now = Date.now();
  for (const room of rooms) {
    for (const o of room.today) {
      const end = Date.parse(o.end);
      if (o.scan || end <= now) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: `${TAG}${o.scheduleId}:${o.day}`,
        content: {
          title: translate('nOverdueTitle', { room: room.name }),
          body: translate('scanToCleanHint'),
          data: { roomId: room.id },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(end + 60_000), channelId: 'overdue' },
      });
    }
  }
}

export async function cancelOverdueAlerts() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}
