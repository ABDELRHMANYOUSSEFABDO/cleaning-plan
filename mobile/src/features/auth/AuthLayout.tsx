import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '@/theme/ThemeProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { Logo, Text } from '@/ui';

/** Shared shell for login / register / forgot password. */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const s = useStyles();
  const { t: tr } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[s.content, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.brand}>
          <Logo size={44} />
          <Text variant="heading" style={s.brandName}>
            {tr('appName')}
          </Text>
        </View>
        <Text variant="title" style={s.title} accessibilityRole="header">
          {title}
        </Text>
        <Text color="textMuted" style={s.subtitle}>
          {subtitle}
        </Text>
        <View style={s.form}>{children}</View>
        {footer ? <View style={s.footer}>{footer}</View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((t) => ({
  root: { flex: 1, backgroundColor: t.colors.background },
  content: { flexGrow: 1, paddingHorizontal: t.spacing.xxl, maxWidth: 480, width: '100%', alignSelf: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, marginBottom: t.spacing.xxxl + 8 },
  brandName: { fontFamily: t.fonts.display, fontSize: 19 },
  title: { marginBottom: t.spacing.xs },
  subtitle: { marginBottom: t.spacing.xxl + 4 },
  form: { gap: t.spacing.lg },
  footer: { marginTop: 'auto', paddingTop: t.spacing.xxl, alignItems: 'center' },
}));
