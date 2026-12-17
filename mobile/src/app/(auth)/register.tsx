import { Link, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View, type TextInputInstance } from 'react-native';
import { errorMessage } from '@/core/api/client';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { useAuth } from '@/features/auth/AuthProvider';
import { registerSchema, validate, type FieldErrors } from '@/features/auth/validation';
import { useI18n } from '@/i18n/I18nProvider';
import { Banner, Button, EmptyState, Input, Text } from '@/ui';

export default function RegisterScreen() {
  const { register } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors<typeof values>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const set = (key: keyof typeof values) => (text: string) => setValues((v) => ({ ...v, [key]: text }));

  async function submit() {
    const { data, errors: fieldErrors } = validate(registerSchema, values);
    setErrors(fieldErrors ?? {});
    setFormError(null);
    if (!data) return;
    setLoading(true);
    try {
      const { requiresEmailConfirmation } = await register(data.name, data.email, data.password);
      if (requiresEmailConfirmation) setConfirmEmail(true);
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  if (confirmEmail) {
    return (
      <AuthLayout title={t('checkInbox')} subtitle={t('confirmSentTo', { email: values.email })}>
        <EmptyState
          icon="mail-open-outline"
          title={t('confirmEmail')}
          message={t('confirmEmailBody')}
          actionLabel={t('backToSignIn')}
          onAction={() => router.replace('/login')}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t('createYourAccount')}
      subtitle={t('registerSubtitle')}
      footer={
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Text color="textMuted">{t('alreadyHaveAccount')}</Text>
          <Link href="/login" asChild>
            <Text variant="bodyStrong" color="accentText">
              {t('signIn')}
            </Text>
          </Link>
        </View>
      }
    >
      {formError ? <Banner tone="danger" title={formError} /> : null}
      <Input
        label={t('fullName')}
        icon="person-outline"
        value={values.name}
        onChangeText={set('name')}
        error={errors.name ? t(errors.name) : null}
        placeholder={t('namePlaceholder')}
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <Input
        ref={emailRef}
        label={t('email')}
        icon="mail-outline"
        value={values.email}
        onChangeText={set('email')}
        error={errors.email ? t(errors.email) : null}
        placeholder={t('emailPlaceholder')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <Input
        ref={passwordRef}
        label={t('password')}
        icon="lock-closed-outline"
        value={values.password}
        onChangeText={set('password')}
        error={errors.password ? t(errors.password) : null}
        hint={t('passwordHint')}
        placeholder={t('createPassword')}
        secret
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button label={t('createAccount')} onPress={submit} loading={loading} />
    </AuthLayout>
  );
}
