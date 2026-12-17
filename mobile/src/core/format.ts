import { getLang, translate } from '@/i18n/I18nProvider';

const locale = () => (getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

/** 24h clock time, e.g. "09:30" — digits stay Latin so times line up in both languages. */
export function fmtTime(iso: string | Date): string {
  return new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

export function fmtDay(iso: string | Date): string {
  return new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
}

export function fmtShortDay(iso: string | Date): string {
  return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
}

/** "42m", "1h 05m" */
export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}${translate('m')}`;
  return `${h}${translate('h')} ${String(m).padStart(2, '0')}${translate('m')}`;
}

export const dayKey = (iso: string | Date) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export const shortId = (id: string) => id.replace(/-/g, '').slice(0, 8).toUpperCase();
