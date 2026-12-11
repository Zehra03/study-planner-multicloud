// Date-only values travel as "YYYY-MM-DD" strings. Weeks start on Monday, and
// a week is named by the date of its Monday (e.g. "2026-12-07").

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function toUtcMs(isoDate) {
  const m = ISO_DATE.exec(isoDate);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Date.UTC rolls 2026-02-30 over to March; such dates are invalid here.
  return new Date(ms).toISOString().slice(0, 10) === isoDate ? ms : null;
}

export function isIsoDate(value) {
  return typeof value === 'string' && toUtcMs(value) !== null;
}

export function addDays(isoDate, days) {
  return new Date(toUtcMs(isoDate) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday of the week that contains the date. */
export function mondayOf(isoDate) {
  const weekday = new Date(toUtcMs(isoDate)).getUTCDay(); // 0 = Sunday
  return addDays(isoDate, -((weekday + 6) % 7));
}

export function isMonday(value) {
  return isIsoDate(value) && mondayOf(value) === value;
}

/** Minutes from midnight for "HH:MM" ("24:00" is the end of the day). */
export function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}
