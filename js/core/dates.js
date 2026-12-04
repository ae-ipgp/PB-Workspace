// Dates are stored as local "YYYY-MM-DD" strings and times as "HH:MM".
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isDate = s => typeof s === 'string' && DATE.test(s);
export const isTime = s => typeof s === 'string' && TIME.test(s);

export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export const today = () => dateKey(new Date());

const utc = key => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export function daysBetween(from, to) {
  if (!isDate(from) || !isDate(to)) return null;
  return Math.round((utc(to) - utc(from)) / 86400000);
}
export const daysUntil = (key, from = today()) => daysBetween(from, key);

export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + n));
}

/** Monday of the week containing `key`. */
export function weekStart(key) {
  const [y, m, d] = key.split('-').map(Number);
  const weekday = (new Date(y, m - 1, d).getDay() + 6) % 7;
  return addDays(key, -weekday);
}

export function formatDate(key, locale, options = { day: 'numeric', month: 'short' }) {
  if (!isDate(key)) return '';
  return new Intl.DateTimeFormat(locale, options).format(new Date(key + 'T12:00:00'));
}

export function formatTime(time, locale) {
  if (!isTime(time)) return '';
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(`2000-01-01T${time}:00`));
}

export function formatTimeRange(start, end, locale) {
  const from = formatTime(start, locale);
  const to = formatTime(end, locale);
  return from && to ? `${from} – ${to}` : from;
}

/** Length between two times on the same day, or null if either is missing or the end is not later. */
export function duration(start, end) {
  if (!isTime(start) || !isTime(end)) return null;
  const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const total = minutes(end) - minutes(start);
  return total > 0 ? { hours: Math.floor(total / 60), minutes: total % 60 } : null;
}
