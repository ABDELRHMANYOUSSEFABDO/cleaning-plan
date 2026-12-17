import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n/I18nProvider';
import { useTheme } from '@/theme/ThemeProvider';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tabIcon =
  (active: IconName, inactive: IconName) =>
  ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => (
    <Ionicons name={focused ? active : inactive} size={size - 2} color={color as string} />
  );

export default function AppTabs() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { t: tr } = useI18n();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.accentText,
        tabBarInactiveTintColor: t.colors.textSubtle,
        tabBarLabelStyle: { fontFamily: t.fonts.medium, fontSize: 11, paddingBottom: 3 },
        tabBarStyle: {
          backgroundColor: t.colors.surface,
          borderTopColor: t.colors.border,
          paddingTop: 4,
          ...(Platform.OS !== 'ios' ? { height: 64 + insets.bottom, paddingBottom: insets.bottom + 8 } : {}),
        },
        sceneStyle: { backgroundColor: t.colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr('tabRooms'), tabBarIcon: tabIcon('grid', 'grid-outline') }} />
      <Tabs.Screen name="scan" options={{ title: tr('tabScan'), tabBarIcon: tabIcon('scan', 'scan-outline') }} />
      <Tabs.Screen name="history" options={{ title: tr('tabHistory'), tabBarIcon: tabIcon('receipt', 'receipt-outline') }} />
      <Tabs.Screen name="profile" options={{ title: tr('tabProfile'), tabBarIcon: tabIcon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}
