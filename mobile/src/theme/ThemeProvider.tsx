import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { useI18n } from '@/i18n/I18nProvider';
import { makeTheme, type Theme } from './tokens';

export type ThemePreference = 'system' | 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

const PREF_KEY = 'theme_preference';
const themes = {
  light: { en: makeTheme('light'), ar: makeTheme('light', true) },
  dark: { en: makeTheme('dark'), ar: makeTheme('dark', true) },
};
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const { lang } = useI18n();
  const [preference, setPref] = useState<ThemePreference>('system');

  useEffect(() => {
    SecureStore.getItemAsync(PREF_KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setPref(v);
      })
      .catch(() => undefined);
  }, []);

  const setPreference = useCallback((p: ThemePreference) => {
    setPref(p);
    SecureStore.setItemAsync(PREF_KEY, p).catch(() => undefined);
  }, []);

  const scheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const value = useMemo(() => ({ theme: themes[scheme][lang], preference, setPreference }), [scheme, lang, preference, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

export const useTheme = (): Theme => useThemeContext().theme;

type Styles = Parameters<typeof StyleSheet.create>[0];

/**
 * Memoised, theme-aware StyleSheet factory:
 *   const useStyles = makeStyles((t) => ({ root: { backgroundColor: t.colors.surface } }));
 * Styles are created once per theme, not per render.
 */
export function makeStyles<S extends Styles>(factory: (theme: Theme) => S & Styles) {
  const cache = new WeakMap<Theme, Readonly<S>>();
  return function useStyles(): Readonly<S> {
    const theme = useTheme();
    const cached = cache.get(theme);
    if (cached) return cached;
    const created = StyleSheet.create(factory(theme));
    cache.set(theme, created);
    return created;
  };
}
