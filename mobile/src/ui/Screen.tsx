import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

interface ScreenProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  /** Wrap content in a ScrollView (default). Use false for FlatList/SectionList screens. */
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}

export function Screen({ children, title, subtitle, headerRight, scroll = true, refreshing, onRefresh, contentStyle }: ScreenProps) {
  const t = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  const header = title ? <ScreenHeader title={title} subtitle={subtitle} right={headerRight} /> : null;

  if (!scroll) {
    return (
      <View style={[s.root, { paddingTop: insets.top }]}>
        <View style={s.fixedHeader}>{header}</View>
        <View style={[s.flex, contentStyle]}>{children}</View>
      </View>
    );
  }

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[s.content, contentStyle]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={onRefresh}
              tintColor={t.colors.primary}
              colors={[t.colors.primary]}
              progressBackgroundColor={t.colors.surface}
            />
          ) : undefined
        }
      >
        {header}
        {children}
      </ScrollView>
    </View>
  );
}

export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.header}>
      <View style={s.flex}>
        {subtitle ? (
          <Text variant="label" color="textMuted">
            {subtitle}
          </Text>
        ) : null}
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  flex: { flex: 1 },
  fixedHeader: { paddingHorizontal: t.spacing.xl },
  content: { paddingHorizontal: t.spacing.xl, paddingBottom: t.spacing.xxxl, gap: t.spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: t.spacing.md,
    paddingTop: t.spacing.lg,
    paddingBottom: t.spacing.xs,
  },
}));
