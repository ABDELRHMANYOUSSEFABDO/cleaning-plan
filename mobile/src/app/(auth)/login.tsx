import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';
import { errorMessage } from '@/core/api/client';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { useAuth } from '@/features/auth/AuthProvider';
import { loginSchema, validate, type FieldErrors } from '@/features/auth/validation';
import { useI18n } from '@/i18n/I18nProvider';
import { Banner, Button, Input, Text } from '@/ui';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors<{ email: string; password: string }>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);

  async function submit() {
    const { data, errors: fieldErrors } = validate(loginSchema, { email, password });
    setErrors(fieldErrors ?? {});
    setFormError(null);
    if (!data) return;
    setLoading(true);
    try {
      await signIn(data.email, data.password);
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      title={t('welcomeBack')}
      subtitle={t('loginSubtitle')}
      footer={
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Text color="textMuted">{t('newHere')}</Text>
          <Link href="/register" asChild>
            <Text variant="bodyStrong" color="accentText">
              {t('createAccount')}
            </Text>
          </Link>
        </View>
      }
    >
      {formError ? <Banner tone="danger" title={formError} /> : null}
      <Input
        label={t('email')}
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        error={errors.email ? t(errors.email) : null}
        placeholder={t('emailPlaceholder')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <View>
        <Input
          ref={passwordRef}
          label={t('password')}
          icon="lock-closed-outline"
          value={password}
          onChangeText={setPassword}
          error={errors.password ? t(errors.password) : null}
          placeholder={t('passwordPlaceholder')}
          secret
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Link href="/forgot-password" asChild>
          <Pressable style={{ alignSelf: 'flex-end', paddingVertical: 10 }} hitSlop={8}>
            <Text variant="label" color="accentText">
              {t('forgotPassword')}
            </Text>
          </Pressable>
        </Link>
      </View>
      <Button label={t('signIn')} onPress={submit} loading={loading} />
    </AuthLayout>
  );
}
