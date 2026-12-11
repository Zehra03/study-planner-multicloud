import type { IsoDate, Time } from './types';

// Date-only arithmetic on "YYYY-MM-DD" strings. The math runs in UTC so a
// daylight-saving change can never shift a day; only "today" and "now" are
// read in the user's local time. Weeks start on Monday, like the worksheet.

const DAY_MS = 86_400_000;

function utc(iso: IsoDate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

const fromUtc = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return fromUtc(utc(value)) === value;
}

/** The local calendar date of a Date (not its UTC date). */
export function toIsoDate(date: Date): IsoDate {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const addDays = (iso: IsoDate, days: number): IsoDate => fromUtc(utc(iso) + days * DAY_MS);

/** 0 = Monday … 6 = Sunday. */
export const weekdayIndex = (iso: IsoDate): number => (new Date(utc(iso)).getUTCDay() + 6) % 7;

export const mondayOf = (iso: IsoDate): IsoDate => addDays(iso, -weekdayIndex(iso));

export const isMonday = (iso: IsoDate): boolean => isIsoDate(iso) && weekdayIndex(iso) === 0;

export const weekDays = (monday: IsoDate): IsoDate[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

export const daysBetween = (from: IsoDate, to: IsoDate): number => Math.round((utc(to) - utc(from)) / DAY_MS);

/** ISO 8601 week number: the week that holds the year's first Thursday is week 1. */
export function isoWeek(iso: IsoDate): { year: number; week: number } {
  const thursday = addDays(mondayOf(iso), 3);
  const year = Number(thursday.slice(0, 4));
  return { year, week: Math.floor(daysBetween(`${year}-01-01`, thursday) / 7) + 1 };
}

/** "08:30" -> 510. "24:00" is the end of the day (1440). */
export function toMinutes(time: Time): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(minutes: number): Time {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

/** Rounds minutes to the nearest step (15 by default). */
export const snapMinutes = (minutes: number, step = 15): number => Math.round(minutes / step) * step;

export function parseIsoDate(iso: IsoDate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Locale-aware date text, e.g. "11 Aralık Cuma". */
export function formatDate(iso: IsoDate, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, options).format(parseIsoDate(iso));
}

/** "7–13 Aralık 2026", "28 Aralık 2026 – 3 Ocak 2027". */
export function formatWeekRange(monday: IsoDate, locale: string): string {
  const sunday = addDays(monday, 6);
  const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  return fmt.formatRange(parseIsoDate(monday), parseIsoDate(sunday));
}

/** 90 -> "1 sa 30 dk" / "1 h 30 min" (units come from the dictionary). */
export function formatDuration(minutes: number, units: { h: string; min: string }): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} ${units.min}`;
  return m === 0 ? `${h} ${units.h}` : `${h} ${units.h} ${m} ${units.min}`;
}

/** Hours with at most one decimal in the locale's style: 4.5 -> "4,5". */
export function formatHours(minutes: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(minutes / 60);
}
