// Festivals, shared team holidays and each person's own days off.

import { addDays, daysBetween, eachDay, makeDay, yearOf } from './dates.js';

const fixed = (month, date) => (year) => makeDay(year, month, date);

export const FESTIVALS = [
  { id: 'new-year', days: 1, on: fixed(1, 1) },
  { id: 'eid-al-fitr', days: 3, hijri: '10-1' },
  { id: 'nowruz', days: 1, on: fixed(3, 21) },
  { id: 'mothers-day', days: 1, on: fixed(3, 21) },
  { id: 'easter-western', days: 1, on: westernEaster },
  { id: 'easter-orthodox', days: 1, on: orthodoxEaster },
  { id: 'labour-day', days: 1, on: fixed(5, 1) },
  { id: 'eid-al-adha', days: 4, hijri: '12-10' },
  { id: 'islamic-new-year', days: 1, hijri: '1-1' },
  { id: 'prophets-birthday', days: 1, hijri: '3-12' },
  { id: 'christmas', days: 1, on: fixed(12, 25) },
];

function westernEaster(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor((b + 8) / 25);
  const e = Math.floor((b - d + 1) / 3);
  const f = (19 * a + b - Math.floor(b / 4) - e + 15) % 30;
  const g = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - f - (c % 4)) % 7;
  const n = f + g - 7 * Math.floor((a + 11 * f + 22 * g) / 451) + 114;
  return makeDay(year, Math.floor(n / 31), (n % 31) + 1);
}

function orthodoxEaster(year) {
  const a = (19 * (year % 19) + 15) % 30;
  const n = a + ((2 * (year % 4) + 4 * (year % 7) - a + 34) % 7) + 114;
  // The Julian calendar runs 13 days behind from 1900 to 2099.
  return addDays(makeDay(year, Math.floor(n / 31), (n % 31) + 1), 13);
}

const hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const hasHijri = hijri.resolvedOptions().calendar === 'islamic-umalqura';

const datesByYear = new Map();

/** Every festival that starts in a calendar year: { key, id, day }. Islamic ones can occur twice. */
export function festivalDates(year) {
  if (datesByYear.has(year)) return datesByYear.get(year);
  const dates = [];
  for (const { id, on } of FESTIVALS) if (on) dates.push({ key: `${id}@${year}`, id, day: on(year) });
  if (hasHijri) {
    const islamic = FESTIVALS.filter((f) => f.hijri);
    for (const day of eachDay(makeDay(year, 1, 1), makeDay(year, 12, 31))) {
      const part = Object.fromEntries(hijri.formatToParts(new Date(`${day}T12:00Z`)).map((p) => [p.type, p.value]));
      const match = islamic.find((f) => f.hijri === `${part.month}-${part.day}`);
      if (match) dates.push({ key: `${match.id}@${part.year}`, id: match.id, day });
    }
  }
  datesByYear.set(year, dates);
  return dates;
}

/** The first time a festival starts on or after a day, or null where the device lacks the calendar. */
export function nextFestival(id, from) {
  for (let year = yearOf(from); year <= yearOf(from) + 2; year += 1) {
    const next = festivalDates(year).find((f) => f.id === id && f.day >= from);
    if (next) return next;
  }
  return null;
}

/** The calendar years in which the holiday behind a key of `state.changes` can usually start. */
function usualYears(key) {
  const at = key.lastIndexOf('@');
  const year = Number(key.slice(at + 1)); // A team holiday that comes once has a date there, and needs no year.
  if (!Number.isInteger(year)) return [];
  if (!FESTIVALS.some((f) => f.hijri && f.id === key.slice(0, at))) return [year];
  // An Islamic year begins in one calendar year and usually ends in the next.
  const begins = Math.floor(621.57 + year * 0.970224);
  return [begins, begins + 1];
}

const ORDER = ['mark', 'festival', 'team', 'own'];
// Among the person's own: a holiday or a sick day inside their vacation isn't a vacation day.
const KIND_ORDER = ['holiday', 'sick', 'vacation'];

/**
 * Days off that touch a period, in date order. `state.changes` holds one-off edits to a festival, a team holiday or
 * an own day off that repeats: new dates, or null when the person removed it for that year.
 */
export function listDaysOff(state, team, from, to, { withRemoved = false } = {}) {
  const list = [];
  const add = (entry) => {
    if (entry.from <= to && entry.to >= from) list.push(entry);
  };
  const skipped = [];
  const addShared = (key, start, length, rest) => {
    const change = state.changes[key];
    if (change === null && (rest.kind ?? 'holiday') === 'holiday') skipped.push({ from: start, to: addDays(start, length - 1), festival: rest.festival, name: rest.name });
    if (change === null && !withRemoved) return;
    add({
      key,
      kind: 'holiday',
      ...rest,
      from: change?.from ?? start,
      to: change?.to ?? addDays(start, length - 1),
      year: yearOf(start), // The one it belongs to, also when it was moved over New Year.
      changed: Boolean(change),
      removed: change === null,
    });
  };

  // One year either side, because a holiday can run over New Year or be moved across it.
  const near = [];
  for (let year = yearOf(from) - 1; year <= yearOf(to) + 1; year += 1) near.push(year);
  // And the years of holidays that were moved here from further away.
  const far = Object.entries(state.changes)
    .filter(([, change]) => change && change.from <= to && change.to >= from)
    .flatMap(([key]) => usualYears(key))
    .filter((year) => !near.includes(year));
  // A date has four digits for its year.
  for (const year of new Set([...far, ...near].filter((y) => y > 0 && y <= 9999))) {
    for (const f of festivalDates(year)) {
      const length = state.festivals[f.id];
      if (length) addShared(f.key, f.day, length, { source: 'festival', festival: f.id });
    }
    for (const h of team.holidays) {
      if (!h.everyYear) continue;
      const [month, date] = h.everyYear.split('-').map(Number);
      addShared(`team:${h.name}@${year}`, makeDay(year, month, date), h.days, { source: 'team', name: h.name });
    }
    for (const d of state.daysOff) {
      if (!d.yearly || year < yearOf(d.from)) continue;
      const [, month, date] = d.from.split('-').map(Number);
      const start = makeDay(year, month, date);
      addShared(`own:${d.id}@${year}`, start, daysBetween(d.from, d.to) + 1, { ...d, source: 'own' });
    }
  }
  for (const h of team.holidays) {
    if (!h.everyYear) addShared(`team:${h.name}@${h.from}`, h.from, daysBetween(h.from, h.to) + 1, { source: 'team', name: h.name });
  }
  for (const d of state.daysOff) if (!d.yearly) add({ ...d, key: `own:${d.id}`, source: 'own' });
  for (const [day, kind] of Object.entries(state.marks)) {
    if (kind === 'work') continue;
    const half = Boolean(state.halfDays?.includes(day));
    // A holiday the person skipped, and then took on this day after all, keeps its name.
    const { festival, name } = (kind === 'holiday' && skipped.find((s) => s.from <= day && s.to >= day)) || {};
    add({ key: `mark:${day}`, source: 'mark', kind, half, from: day, to: day, ...(festival && { festival }), ...(name && { name }) });
  }
  return list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/**
 * The person's own days off, and the holidays they moved, that lie wholly before or after a period, in date order, so
 * none of them is out of reach. Apart from listDaysOff, because a mistyped year would have that work out every festival
 * up to then.
 */
export function ownOutside(state, team, from, to) {
  const isOutside = (span) => span.from > to || span.to < from;
  const find = (key, span) => listDaysOff(state, team, span.from, span.to).find((d) => d.key === key);
  const list = [
    // One that repeats every year is in the period too, unless it starts later.
    ...state.daysOff.filter((d) => isOutside(d) && (d.from > to || !d.yearly) && !(d.yearly && state.changes[`own:${d.id}@${yearOf(d.from)}`]))
      .map((d) => {
        if (!d.yearly) return { ...d, key: `own:${d.id}`, source: 'own' };
        const year = yearOf(d.from);
        const key = `own:${d.id}@${year}`;
        return { ...d, key, source: 'own', year, removed: state.changes[key] === null };
      }),
    ...Object.entries(state.marks).filter(([day, kind]) => kind !== 'work' && (day < from || day > to))
      .map(([day]) => find(`mark:${day}`, { from: day, to: day })),
    // One from before the period that was moved within that time, such as an Eid some years ago, is over and done with.
    ...Object.entries(state.changes).filter(([, change]) => change && isOutside(change))
      .map(([key, change]) => find(key, change))
      .filter((d) => d && (d.from > to || d.year >= yearOf(from))),
  ];
  return list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/**
 * New dates for an own day off that repeats, typed over the ones `shown` for some year: { from, to } of its first year.
 * The years it already had stay, so dates in another year than the one shown only change the day and the month.
 */
export function everyYearFrom(saved, shown, dates, today) {
  let { from } = saved;
  if (dates.from !== shown.from) {
    const [year, month, date] = dates.from.split('-').map(Number);
    from = makeDay(year - (yearOf(shown.from) - yearOf(saved.from)), month, date);
    // A few days across New Year is a correction. Months away in another year is another year.
    const otherYear = yearOf(from) !== yearOf(saved.from) && Math.abs(daysBetween(saved.from, from)) > 183;
    if (otherYear && (from < saved.from || saved.from <= today)) from = makeDay(Math.min(yearOf(saved.from), year), month, date);
  }
  return { from, to: addDays(from, daysBetween(dates.from, dates.to)) };
}

/** Map of day to the day off that applies on it. A mark on a single day wins over everything. */
export function daysOffByDay(state, team, from, to) {
  const byDay = new Map();
  const list = listDaysOff(state, team, from, to)
    .sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  for (const entry of list) {
    for (const day of eachDay(entry.from > from ? entry.from : from, entry.to < to ? entry.to : to)) {
      if (!byDay.has(day) && state.marks[day] !== 'work') byDay.set(day, entry);
    }
  }
  return byDay;
}

/** The days off of a period that count on at least one of its days: not one worked through or replaced by another. */
export function appliedDaysOff(state, team, from, to) {
  const applied = new Set([...daysOffByDay(state, team, from, to).values()].map((d) => d.key));
  return listDaysOff(state, team, from, to).filter((d) => applied.has(d.key));
}
