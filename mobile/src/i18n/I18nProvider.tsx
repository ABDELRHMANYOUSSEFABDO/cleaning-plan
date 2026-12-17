import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, DevSettings, I18nManager, Platform } from 'react-native';
import { ar, en, type StringKey } from './strings';

export type Lang = 'en' | 'ar';
const LANG_KEY = 'app_language';
/** Remembers which language we already reloaded for, so a host that can't flip RTL (e.g. Expo Go) never loops. */
const RELOAD_KEY = 'app_language_reloaded_for';
const tables = { en, ar } as const;

/** Module-level copy so non-React code (formatters, notifications) speaks the same language. */
let currentLang: Lang = I18nManager.isRTL ? 'ar' : 'en';
export const getLang = () => currentLang;

export function translate(key: StringKey, params?: Record<string, string | number>, lang: Lang = currentLang): string {
  let s = tables[lang][key] ?? en[key];
  if (params) for (const [k, v] of Object.entries(params)) s = s.replace(`{${k}}`, String(v));
  return s;
}

/** Native RTL needs a JS reload after flipping; returns true when one is required. */
function applyDirection(lang: Lang): boolean {
  const rtl = lang === 'ar';
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = lang;
    }
    return false;
  }
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return true;
}

async function reloadApp() {
  try {
    await Updates.reloadAsync();
  } catch {
    if (__DEV__) DevSettings.reload();
    else Alert.alert(translate('restartNeeded'), translate('restartNeededBody'));
  }
}

interface I18nValue {
  lang: Lang;
  isRTL: boolean;
  t: (key: StringKey, params?: Record<string, string | number>) => string;
  setLang: (lang: Lang) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(currentLang);

  useEffect(() => {
    SecureStore.getItemAsync(LANG_KEY)
      .then((saved) => {
        if (saved !== 'en' && saved !== 'ar') return;
        currentLang = saved;
        setLangState(saved);
        if (!applyDirection(saved)) return SecureStore.deleteItemAsync(RELOAD_KEY);
        // Direction still wrong after start-up: reload once, never twice for the same language.
        return SecureStore.getItemAsync(RELOAD_KEY).then(async (done) => {
          if (done === saved) return;
          await SecureStore.setItemAsync(RELOAD_KEY, saved);
          await reloadApp();
        });
      })
      .catch(() => undefined);
  }, []);

  const setLang = useCallback((next: Lang) => {
    currentLang = next;
    setLangState(next);
    SecureStore.setItemAsync(LANG_KEY, next)
      .catch(() => undefined)
      .finally(async () => {
        if (!applyDirection(next)) return;
        await SecureStore.setItemAsync(RELOAD_KEY, next).catch(() => undefined);
        await reloadApp();
      });
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ lang, isRTL: lang === 'ar', setLang, t: (key, params) => translate(key, params, lang) }),
    [lang, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
