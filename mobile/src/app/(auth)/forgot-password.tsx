import { useRouter } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/core/api/client';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { useAuth } from '@/features/auth/AuthProvider';
import { forgotSchema, validate } from '@/features/auth/validation';
import { useI18n } from '@/i18n/I18nProvider';
import type { StringKey } from '@/i18n/strings';
import { Banner, Button, Input } from '@/ui';

export default function ForgotPasswordScreen() {
  const { forgotPassword } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<StringKey | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit() {
    const { data, errors } = validate(forgotSchema, { email });
    setError(errors?.email);
    setFormError(null);
    if (!data) return;
    setLoading(true);
    try {
      setSent(await forgotPassword(data.email));
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title={t('resetTitle')} subtitle={t('resetSubtitle')}>
      {sent ? <Banner tone="success" title={t('checkEmail')} message={sent} /> : null}
      {formError ? <Banner tone="danger" title={formError} /> : null}
      {!sent ? (
        <>
          <Input
            label={t('email')}
            icon="mail-outline"
            value={email}
            onChangeText={setEmail}
            error={error ? t(error) : null}
            placeholder={t('emailPlaceholder')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={submit}
          />
          <Button label={t('sendResetLink')} onPress={submit} loading={loading} />
        </>
      ) : null}
      <Button label={t('backToSignIn')} variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
    </AuthLayout>
  );
}
