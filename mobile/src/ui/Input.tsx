import Ionicons from '@expo/vector-icons/Ionicons';
import { forwardRef, useState, type ComponentProps } from 'react';
import { Pressable, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { makeStyles, useTheme } from '@/theme/ThemeProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { Text } from './Text';

export interface InputProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Shows an eye toggle and hides the value. */
  secret?: boolean;
}

export const Input = forwardRef<TextInputInstance, InputProps>(function Input(
  { label, error, hint, icon, secret, style, onFocus, onBlur, ...rest },
  ref,
) {
  const t = useTheme();
  const s = useStyles();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const { t: tr, isRTL } = useI18n();

  const borderColor = error ? t.colors.danger : focused ? t.colors.primary : t.colors.border;

  return (
    <View style={s.wrap}>
      <Text variant="label" color="textMuted" style={s.label}>
        {label}
      </Text>
      <View style={[s.field, { borderColor }, focused && s.focused]}>
        {icon ? <Ionicons name={icon} size={18} color={focused ? t.colors.primary : t.colors.textSubtle} /> : null}
        <TextInput
          ref={ref}
          {...rest}
          accessibilityLabel={label}
          secureTextEntry={secret ? hidden : rest.secureTextEntry}
          placeholderTextColor={t.colors.textSubtle}
          selectionColor={t.colors.accent}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[s.input, { textAlign: isRTL ? 'right' : 'left' }, style]}
        />
        {secret ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={hidden ? tr('showPassword') : tr('hidePassword')}
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={t.colors.textSubtle} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="caption" color="danger" style={s.below}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textSubtle" style={s.below}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

const useStyles = makeStyles((t) => ({
  wrap: { gap: 0 },
  label: { marginBottom: t.spacing.xs + 2 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.sm,
    height: 52,
    paddingHorizontal: t.spacing.md + 2,
    borderRadius: t.radius.md,
    borderWidth: 1.5,
    backgroundColor: t.colors.surface,
  },
  focused: { backgroundColor: t.colors.surface },
  input: { flex: 1, height: '100%', color: t.colors.text, fontFamily: t.fonts.regular, fontSize: 15 },
  below: { marginTop: t.spacing.xs + 2 },
}));
