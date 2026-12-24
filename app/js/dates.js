// A day is a 'YYYY-MM-DD' string and a time of day is minutes since midnight.
// Day arithmetic runs in UTC, so daylight-saving changes can't shift a date.

const DAY_MS = 86_400_000;

const pad = (n) => String(n).padStart(2, '0');
const toUtc = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export const makeDay = (year, month, date) => fromUtc(Date.UTC(year, month - 1, date));
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(toUtc(v)) && fromUtc(toUtc(v)) === v;
/** A year typed as "26" means 2026, but a date box gives it as 0026. */
export const fullYear = (day) => day.replace(/^00(?=\d\d-)/, '20');
export const yearOf = (day) => Number(day.slice(0, 4));

export const addDays = (day, n) => fromUtc(toUtc(day) + n * DAY_MS);
export const daysBetween = (from, to) => (toUtc(to) - toUtc(from)) / DAY_MS;
export const weekday = (day) => new Date(toUtc(day)).getUTCDay(); // 0 is Sunday

/** The day as a Date for Intl formatters that use timeZone 'UTC'. */
export const utcDate = (day) => new Date(toUtc(day));

/** Never goes past the last day, because the one after 31 December 9999 isn't a day any more. */
export const eachDay = (from, to) => Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));

export function weekRange(day, weekStart) {
  const from = addDays(day, -((weekday(day) - weekStart + 7) % 7));
  return { from, to: addDays(from, 6) };
}

export function monthRange(day) {
  const [y, m] = day.split('-').map(Number);
  return { from: makeDay(y, m, 1), to: makeDay(y, m + 1, 0) };
}

// The device's own clock, in local time.

export const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const minuteOf = (ms) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};
export const msAt = (day, minute) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 0, minute).getTime();
};

// Values of <input type="time">.

export const toClock = (minute) => `${pad(Math.floor(minute / 60) % 24)}:${pad(minute % 60)}`;
export const fromClock = (text) => {
  const match = /^(\d{2}):(\d{2})/.exec(text ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
