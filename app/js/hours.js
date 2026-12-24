// Hours worked, hours planned, and how they compare. Everything is in whole minutes.

import {
  addDays, dayOf, daysBetween, eachDay, makeDay, minuteOf, monthRange, weekday, yearOf,
} from './dates.js';
import { daysOffByDay } from './daysoff.js';

export const DAY_MINUTES = 1440;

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
      target: expected && !dayOff ? plan : 0,
      saved: expected && dayOff ? plan : 0,
    };
  });
}

/** How far over (+) or under (-) its plan a day is. Today and later days only count once they go over. */
export function dayBalance(d, today) {
  const difference = d.worked - d.target;
  return d.day < today ? difference : Math.max(0, difference);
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

/** What is missing to finish the plan for these days, and the workdays left to do it. Today is one until its hours are done. */
export function stillToWork(days, today) {
  const { worked, target } = sumUp(days, today);
  const left = Math.max(0, target - worked);
  const workdays = days.filter((d) => d.day >= today && d.worked < d.target).length;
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
 * would have been workdays. A vacation over a festival, a sick day or a day with no planned hours costs nothing.
 */
export function vacationDaysUsed(state, team, year, until = makeDay(year, 12, 31)) {
  let used = 0;
  for (const [day, off] of daysOffByDay(state, team, makeDay(year, 1, 1), until)) {
    if (off.kind === 'vacation' && planOn(state.plans, day) > 0) used += 1;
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

/** True when the clock has run so long that stopping was probably forgotten. After a whole day it certainly was. */
export function looksForgotten(active, plan, now) {
  const since = Math.max(active.since, active.stillWorkingAt ?? 0);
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

/** What is wrong with each edited entry: 'missing', 'same', 'future', 'overlap' or null. */
export function entryProblems(state, day, entries, now, activeIn = state.active?.in) {
  const shift = (list, by) => (list ?? []).map((e) => ({ in: e.in + by, out: e.out + by }));
  const others = [
    ...shift(state.days[addDays(day, -1)], -DAY_MINUTES),
    ...shift(state.days[addDays(day, 1)], DAY_MINUTES),
  ];
  if (state.active) {
    const start = state.active.day === day ? activeIn : state.active.in;
    others.push({ in: start + daysBetween(day, state.active.day) * DAY_MINUTES, out: Infinity });
  }
  const limit = minutesAfter(day, now);
  return entries.map((entry, i) => {
    if (entry.in == null || entry.out == null) return 'missing';
    if (entry.in === entry.out) return 'same';
    if (entry.out > limit) return 'future';
    const clashes = (e) => e.in != null && e.out != null && entry.in < e.out && e.in < entry.out;
    return others.some(clashes) || entries.some((e, j) => j !== i && clashes(e)) ? 'overlap' : null;
  });
}
