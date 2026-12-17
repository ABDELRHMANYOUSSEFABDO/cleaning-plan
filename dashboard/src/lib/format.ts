const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

export const fmtTime = (iso: string | Date) => time.format(new Date(iso));
export const fmtDay = (iso: string | Date) => day.format(new Date(iso));
export const fmtDayShort = (iso: string | Date) => dayShort.format(new Date(iso));

export function fmtDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r ? `${h}h ${String(r).padStart(2, '0')}m` : `${h}h`;
}

export const fmtHours = (minutes: number) => `${(minutes / 60).toFixed(1)} h`;

/** Period keys from the API ("2026-12-14", "2026-12") → readable labels. */
export function fmtPeriod(key: string, granularity: 'day' | 'week' | 'month'): string {
  if (granularity === 'month') return month.format(new Date(`${key}-01T12:00:00`));
  const d = new Date(`${key}T12:00:00`);
  return granularity === 'week' ? `Wk of ${dayShort.format(d)}` : day.format(d);
}

// ------------------------------------------------------------------ local date helpers

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Monday-based week (matches the API's ISO weeks). */
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

export const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toTimeInput = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const toDateTimeInput = (d: Date) => `${toDateInput(d)}T${toTimeInput(d)}`;
/** "2026-12-16" + "09:30" in the browser's zone → Date */
export const fromInputs = (date: string, t: string) => new Date(`${date}T${t}`);

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
