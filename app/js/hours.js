// Hours worked, hours planned, and how they compare. Everything is in whole minutes.

import {
  addDays, dayOf, daysBetween, eachDay, makeDay, minuteOf, monthRange, msAt, weekday, yearOf,
} from './dates.js';
import { daysOffByDay } from './daysoff.js';

export const DAY_MINUTES = 1440;
/** When TeamTime was last open longer ago than this, in milliseconds, it was closed or asleep in between. */
export const GAP = 15 * 60_000;

/** The plan in force on a day: its minutes for each weekday, from Sunday. */
export const weekPlanOn = (plans, day) => (plans.findLast((p) => p.from <= day) ?? plans[0]).minutes;

/** Planned minutes for a day, from the plan that was in force then. */
export const planOn = (plans, day) => weekPlanOn(plans, day)[weekday(day)];

/**
 * Use a new plan from one day on. Earlier days keep the plan they were worked under. Plans that began after that day
 * are replaced, but ones that are still to come stay.
 */
export function changePlan(plans, from, minutes, today = from) {
  const known = from > today ? from : today;
  return [...plans.filter((p) => p.from < from), { from, minutes }, ...plans.filter((p) => p.from > known)];
}

// Vacation days and free hours: `state` has the numbers in force now. When one changes, `state.earlier` keeps what it was
// before this year or month, as { before, value }, oldest first.

/** The `vacationDays` or `freeMinutes` (`what`) that were, or are, in force on a day. */
export const allowanceOn = (state, what, day) => (state.earlier?.[what]?.find((e) => day < e.before)?.value ?? state[what]);

/** Change the vacation days from this year on, or the free hours from this month on. Earlier ones keep what they had. */
export function changeAllowance(state, what, value, today) {
  const old = state[what];
  if (value === old) return;
  const before = what === 'vacationDays' ? makeDay(yearOf(today), 1, 1) : monthRange(today).from;
  const known = state.earlier?.[what] ?? [];
  if (old !== undefined && !known.some((e) => e.before >= before)) {
    state.earlier = { ...state.earlier, [what]: [...known, { before, value: old }] };
  }
  state[what] = value;
}

/** The part of a day's plan that is left to work with this day off, or with none. Half a day off leaves half. */
export function planBeside(off, plan) {
  if (!off) return plan;
  return off.half ? Math.floor(plan / 2) : 0;
}

export const elapsed = (active, now) => Math.max(0, Math.floor((now - active.since) / 60_000));

/**
 * Each day of a period with its hours. Work past midnight belongs to the day it started.
 * Days before the person began using the app are only expected if they have hours on them.
 * A clock left running counts for at most a day.
 */
export function daysIn(state, team, from, to, now) {
  const off = daysOffByDay(state, team, from, to);
  return eachDay(from, to).map((day) => {
    const entries = state.days[day] ?? [];
    const running = state.active?.day === day ? { in: state.active.in, minutes: Math.min(DAY_MINUTES, elapsed(state.active, now)) } : null;
    const worked = entries.reduce((sum, e) => sum + e.out - e.in, running?.minutes ?? 0);
    const plan = planOn(state.plans, day);
    const dayOff = off.get(day) ?? null;
    const expected = day >= state.startDate || worked > 0;
    return {
      day, entries, running, worked, plan,
      off: dayOff,
      target: expected ? planBeside(dayOff, plan) : 0,
      saved: expected ? plan - planBeside(dayOff, plan) : 0,
    };
  });
}

/**
 * How far over (+) or under (-) its plan a day is. Today and later days only count once they go over, and so does a day
 * whose clock still runs, for example a night shift after midnight.
 */
export function dayBalance(d, today) {
  const difference = d.worked - d.target;
  return d.day < today && !d.running ? difference : Math.max(0, difference);
}

/** Totals for a list of days. `balance` is how far ahead (+) or behind (-) the plan the person is. */
export function sumUp(days, today) {
  const total = { worked: 0, target: 0, saved: 0, balance: 0 };
  for (const d of days) {
    total.worked += d.worked;
    total.target += d.target;
    total.saved += d.saved;
    total.balance += dayBalance(d, today);
  }
  return total;
}

/** Whether these days have a plan to compare with. Hours worked on days off are still ahead of one. */
export const isPlanned = ({ target, saved }) => target > 0 || saved > 0;

/**
 * What is missing to finish the plan for these days, and the workdays left to do it. Today is one until its hours are done,
 * and so is yesterday while its clock still runs.
 */
export function stillToWork(days, today) {
  const { worked, target } = sumUp(days, today);
  const left = Math.max(0, target - worked);
  const workdays = days.filter((d) => (d.day >= today || d.running) && d.worked < d.target).length;
  return { left, workdays, perDay: workdays ? Math.round(left / workdays) : 0 };
}

/** The average length of the days that have hours, and how many there are. */
export function averageDay(days) {
  const worked = days.filter((d) => d.worked > 0);
  const sum = worked.reduce((minutes, d) => minutes + d.worked, 0);
  return { days: worked.length, minutes: worked.length ? Math.round(sum / worked.length) : 0 };
}

/**
 * When the person usually starts, in minutes after midnight: the middle of their last ten starts, to the nearest
 * five minutes. Null with fewer than three days to go by. `except` leaves out the day being asked about.
 */
export function usualStart(state, except) {
  const starts = Object.keys(state.days)
    .filter((day) => day !== except && state.days[day].length)
    .sort()
    .slice(-10)
    .map((day) => state.days[day][0].in)
    .sort((a, b) => a - b);
  return starts.length < 3 ? null : Math.round(starts[Math.floor(starts.length / 2)] / 5) * 5;
}

/**
 * Vacation days used in a calendar year, up to a day or to its end: days that end up as the person's vacation and
 * would have been workdays. Half a day of vacation uses half a day. A vacation over a festival, a sick day or a day
 * with no planned hours costs nothing.
 */
export function vacationDaysUsed(state, team, year, until = makeDay(year, 12, 31)) {
  let used = 0;
  for (const [day, off] of daysOffByDay(state, team, makeDay(year, 1, 1), until)) {
    if (off.kind === 'vacation' && planOn(state.plans, day) > 0) used += off.half ? 0.5 : 1;
  }
  return used;
}

/**
 * A month's totals with its free hours: time the person may be short without falling behind.
 * They cover a shortfall up to their size, being ahead leaves them unused, and nothing carries over.
 */
export function withFreeTime(total, free = 0) {
  const freeUsed = Math.min(free, Math.max(0, -total.balance));
  return { ...total, balance: total.balance + freeUsed, free, freeUsed };
}

/** A moment as minutes after midnight on another day, so it can pass 1440. */
const minutesAfter = (day, ms) => daysBetween(day, dayOf(ms)) * DAY_MINUTES + minuteOf(ms);

/** The finished entry for a running clock. */
export function finish(active, now) {
  const wall = minutesAfter(active.day, now);
  const real = active.in + elapsed(active, now);
  // They differ by more than rounding only if the device changed time zone or daylight saving on the way.
  return { in: active.in, out: Math.abs(wall - real) <= 1 ? wall : real };
}

/**
 * True when the clock has run so long that stopping was probably forgotten. After a whole day it certainly was.
 * Someone who said they were still working isn't asked again for as long. But said in the evening, it is no answer for
 * the next morning, so past midnight it only holds for three hours.
 */
export function looksForgotten(active, plan, now) {
  const said = active.stillWorkingAt ?? 0;
  const holds = dayOf(said) === active.day && (dayOf(now) === active.day || now - said < 3 * 3_600_000);
  const since = holds ? Math.max(active.since, said) : active.since;
  return elapsed(active, now) >= DAY_MINUTES || (now - since) / 60_000 >= Math.max(12 * 60, plan + 3 * 60);
}

/** A likely leaving time for a forgotten clock: when that day's plan would have been complete. */
export function likelyEnd(active, remaining, now) {
  return Math.min(active.in + Math.max(60, remaining), minutesAfter(active.day, now));
}

/** Turn two clock times into an entry. An end before the start means the next day. */
export function toEntry(start, end) {
  if (start == null || end == null) return { in: start, out: end };
  return { in: start, out: end < start ? end + DAY_MINUTES : end };
}

/**
 * True when the start someone gives their running clock is later than now, so it means last night: they pressed Start
 * after midnight. Not when that would be so long ago that it's more likely a mistake.
 */
export function startsLastNight(today, start, plan, now) {
  if (start == null || msAt(today, start) <= now) return false;
  const day = addDays(today, -1);
  return !looksForgotten({ day, in: start, since: msAt(day, start) }, plan, now);
}

/**
 * What is wrong with new times for the running clock. Without an end it still runs, and is checked up to now.
 * `entries` are the other hours of the day it starts on.
 */
export function clockProblem(state, day, { in: start, out }, entries, now) {
  const end = minutesAfter(day, now);
  if (out === null && start === end) return null; // Nothing to overlap yet.
  const until = start > end ? Infinity : end;
  return entryProblems({ ...state, active: null }, day, [...entries, { in: start, out: out ?? until }], now).at(-1);
}

// The longest day someone can choose when they plan their week.
const LONG_DAY = 16 * 60;

/** True for hours so long that one of the times is probably a slip, such as 5 in the morning for 5 in the afternoon. */
export const isVeryLong = (entry, plan) => entry.in != null && entry.out != null && entry.out - entry.in > Math.max(LONG_DAY, plan);

/**
 * What is wrong with each edited entry: 'missing', 'same', 'future', 'backwards' (the end is before the start, and the
 * next day hasn't come), 'clockRunning' (since an earlier day), 'overlap' or null.
 */
export function entryProblems(state, day, entries, now, activeIn = state.active?.in) {
  const shift = (list, by) => (list ?? []).map((e) => ({ in: e.in + by, out: e.out + by }));
  const others = [
    ...shift(state.days[addDays(day, -1)], -DAY_MINUTES),
    ...shift(state.days[addDays(day, 1)], DAY_MINUTES),
  ];
  const clashes = (a, b) => b.in != null && b.out != null && a.in < b.out && b.in < a.out;
  let sinceEarlier = null;
  if (state.active) {
    const start = state.active.day === day ? activeIn : state.active.in;
    const running = { in: start + daysBetween(day, state.active.day) * DAY_MINUTES, out: Infinity };
    if (state.active.day < day) sinceEarlier = running;
    else others.push(running);
  }
  const limit = minutesAfter(day, now);
  return entries.map((entry, i) => {
    if (entry.in == null || entry.out == null) return 'missing';
    if (entry.in === entry.out) return 'same';
    if (entry.out > limit) return entry.in <= limit && limit < DAY_MINUTES && entry.out > DAY_MINUTES ? 'backwards' : 'future';
    if (sinceEarlier && clashes(entry, sinceEarlier)) return 'clockRunning';
    return others.some((e) => clashes(entry, e)) || entries.some((e, j) => j !== i && clashes(entry, e)) ? 'overlap' : null;
  });
}
