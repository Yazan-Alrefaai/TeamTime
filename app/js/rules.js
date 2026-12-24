// A company's rules in a link: planned hours, week start, time off, festivals and holidays.
// They travel after the # of the address, which browsers never send to a server. Nothing personal goes in:
// no name, no hours, no vacations or sick days.

import { addDays, daysBetween, isDay, weekRange, yearOf } from './dates.js';
import { changePlan } from './hours.js';
import { MAX_DAYS, readTeam, WEEKDAYS } from './team.js';
import { t } from './words.js';

const PREFIX = '#rules=';
// More than any company has, and few enough that a made-up link can't flood someone's days off.
const MAX_HOLIDAYS = 100;

const daysLong = (d) => daysBetween(d.from, d.to) + 1;

/** A yearly date in an ordinary year, so counting on from it never ends on 29 February. That day itself stays. */
const inOrdinaryYear = (day) => (day.endsWith('-02-29') ? day : `2027${day.slice(4)}`);

/** A holiday in parts short enough for a link. Almost every holiday is one part. */
function partsOf(d) {
  const name = d.name.trim() || t('holiday');
  const first = d.yearly ? inOrdinaryYear(d.from) : d.from;
  const parts = [];
  for (let done = 0; done < daysLong(d); done += MAX_DAYS) {
    const from = addDays(first, done);
    const length = Math.min(MAX_DAYS, daysLong(d) - done);
    parts.push(d.yearly
      ? { name, everyYear: from.slice(5), ...(length > 1 && { days: length }) }
      : { name, from, ...(length > 1 && { to: addDays(from, length - 1) }) });
  }
  return parts;
}

/** A person's rules, in the same shape as team.json. Their holidays go too, but not ones already over. */
export function rulesOf(state, today) {
  const { minutes } = state.plans.at(-1);
  const holidays = state.daysOff
    .filter((d) => d.kind === 'holiday' && (d.yearly || d.to >= today))
    .flatMap(partsOf)
    .slice(0, MAX_HOLIDAYS); // Nobody could open a link with more.
  return {
    weekStartsOn: WEEKDAYS[state.weekStart],
    hoursPerDay: Object.fromEntries(WEEKDAYS.map((day, i) => [day, minutes[i] / 60])),
    vacationDaysPerYear: state.vacationDays ?? 0,
    freeHoursPerMonth: (state.freeMinutes ?? 0) / 60,
    festivals: { ...state.festivals },
    holidays,
  };
}

const toBase64Url = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text) => new TextDecoder('utf-8', { fatal: true })
  .decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

/** The address that opens TeamTime at `base` with these rules. */
export const rulesLink = (raw, base) => `${base}${PREFIX}${toBase64Url(JSON.stringify(raw))}`;

/** Rules checked the same way as team.json. Throws if anything in them is wrong. */
export function readRules(raw) {
  if (Array.isArray(raw?.holidays) && raw.holidays.length > MAX_HOLIDAYS) throw new Error(`More than ${MAX_HOLIDAYS} holidays.`);
  const { team, problems } = readTeam(raw);
  if (problems.length) throw new Error(problems.join(' '));
  return { raw, team };
}

/** The rules in the # part of an address, or null if it has none. Throws if they can't be read. */
export function rulesInLink(hash) {
  if (!hash.startsWith(PREFIX)) return null;
  return readRules(JSON.parse(fromBase64Url(hash.slice(PREFIX.length))));
}

/** The holidays' names, each once: a long holiday travels in parts. */
export const holidayNames = (holidays) => [...new Set(holidays.map((d) => d.name))];

/** True when holiday `a` already has all the days of `b`. */
function covers(a, b) {
  if (a.kind !== 'holiday' || a.yearly !== b.yearly) return false;
  if (!a.yearly) return a.from <= b.from && a.to >= b.to;
  const skipped = daysBetween(inOrdinaryYear(a.from), inOrdinaryYear(b.from));
  return skipped >= 0 && skipped + daysLong(b) <= daysLong(a);
}

/**
 * The rules' holidays as the person's own days off, leaving out any already over and any whose days are all
 * holidays the person already has. A yearly one starts at its next date, so past months stay as they were.
 */
export function holidayEntries(team, today, existing = []) {
  const entries = [];
  for (const holiday of team.holidays) {
    let entry;
    if (holiday.everyYear) {
      let year = yearOf(today);
      // Next year if this year's has ended, and the next leap year for 29 February.
      const end = (y) => addDays(`${y}-${holiday.everyYear}`, holiday.days - 1);
      while (!isDay(`${year}-${holiday.everyYear}`) || end(year) < today) year += 1;
      const from = `${year}-${holiday.everyYear}`;
      entry = { name: holiday.name, kind: 'holiday', from, to: end(year), yearly: true };
    } else if (holiday.to >= today) {
      entry = { name: holiday.name, kind: 'holiday', from: holiday.from, to: holiday.to, yearly: false };
    } else continue;
    if (![...existing, ...entries].some((d) => covers(d, entry))) entries.push({ id: Math.random().toString(36).slice(2), ...entry });
  }
  return entries;
}

const samePlan = (a, b) => a.every((m, i) => m === b[i]);

/** True when using the rules would change nothing. */
export function usesRules(state, team, today) {
  const festivals = Object.entries(team.festivals);
  return state.weekStart === team.weekStart
    && samePlan(state.plans.at(-1).minutes, team.minutes)
    && state.vacationDays === team.vacationDays
    && state.freeMinutes === team.freeMinutes
    && festivals.length === Object.keys(state.festivals).length
    && festivals.every(([id, days]) => state.festivals[id] === days)
    && holidayEntries(team, today, state.daysOff).length === 0;
}

/**
 * Use the rules from a link, the same as changing each one in Settings. The planned hours change from
 * this week on. Hours, vacations, sick days and the person's other holidays stay as they are.
 */
export function applyRules(state, team, today) {
  if (!samePlan(state.plans.at(-1).minutes, team.minutes)) {
    // This week by both the old and the new week start, so no day already worked gets a new plan.
    const old = weekRange(today, state.weekStart).from;
    const fresh = weekRange(today, team.weekStart).from;
    state.plans = changePlan(state.plans, old > fresh ? old : fresh, [...team.minutes]);
  }
  state.weekStart = team.weekStart;
  state.vacationDays = team.vacationDays;
  state.freeMinutes = team.freeMinutes;
  state.festivals = { ...team.festivals };
  state.daysOff.push(...holidayEntries(team, today, state.daysOff));
}
