import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayOf, fullYear, isDay, monthRange, msAt, weekRange, weekday } from '../app/js/dates.js';
import {
  averageDay, changePlan, clockProblem, dayBalance, daysIn, entryProblems, finish, isVeryLong, likelyEnd, looksForgotten, planOn,
  startsLastNight, stillToWork, sumUp, toEntry, usualStart,
} from '../app/js/hours.js';
import { newState } from '../app/js/store.js';

const H = 60;
// Sunday 10h, Monday 7h, Tuesday to Thursday 6h, Friday off, Saturday 5h: 40 hours.
const WEEK = [10 * H, 7 * H, 6 * H, 6 * H, 6 * H, 0, 5 * H];
const TEAM = { weekStart: 0, minutes: WEEK, festivals: {}, holidays: [] };
const entry = (from, to) => ({ in: from * H, out: to * H });

// Sunday 6 December 2026 starts the week used in most tests.
const SUN = '2026-12-06';
const day = (n) => addDays(SUN, n);
const stateWith = (changes = {}) => ({ ...newState(TEAM, '2026-01-01'), ...changes });
const week = (state, now, team = TEAM) => daysIn(state, team, SUN, day(6), now);

test('dates: weeks start on the chosen day', () => {
  assert.equal(weekday(SUN), 0);
  assert.deepEqual(weekRange('2026-12-10', 0), { from: '2026-12-06', to: '2026-12-12' });
  assert.deepEqual(weekRange('2026-12-10', 6), { from: '2026-12-05', to: '2026-12-11' });
  assert.deepEqual(weekRange('2026-12-06', 0), { from: '2026-12-06', to: '2026-12-12' });
  assert.deepEqual(weekRange('2026-12-06', 1), { from: '2026-11-30', to: '2026-12-06' });
});

test('dates: months, including leap years, and invalid dates', () => {
  assert.deepEqual(monthRange('2026-12-10'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(monthRange('2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(isDay('2027-02-29'), false);
  assert.equal(isDay('2028-02-29'), true);
  assert.equal(isDay('yesterday'), false);
  assert.equal(fullYear('0026-12-20'), '2026-12-20', 'a year typed with two digits');
  assert.equal(fullYear('2026-12-20'), '2026-12-20');
});

test('a full week adds up to 40 hours', () => {
  const state = stateWith({
    days: {
      [day(0)]: [entry(8, 18)],
      [day(1)]: [entry(9, 13), entry(14, 17)],
      [day(2)]: [entry(9, 15)],
      [day(3)]: [entry(9, 15)],
      [day(4)]: [entry(9, 15)],
      [day(6)]: [entry(9, 14)],
    },
  });
  const total = sumUp(week(state, msAt(day(8), 0)), day(8));
  assert.deepEqual(total, { worked: 40 * H, target: 40 * H, saved: 0, balance: 0 });
});

test('in the middle of a day, only finished days can put you behind', () => {
  const state = stateWith({
    days: { [day(0)]: [entry(8, 18)], [day(1)]: [entry(9, 17)], [day(2)]: [entry(9, 14)], [day(3)]: [entry(9, 15)] },
    active: { day: day(4), in: 9 * H, since: msAt(day(4), 9 * H) },
  });
  const days = week(state, msAt(day(4), 12 * H));
  assert.equal(days[4].worked, 3 * H);
  assert.deepEqual(days[4].running, { in: 9 * H, minutes: 3 * H });
  assert.equal(days[3].running, null);
  const total = sumUp(days, day(4));
  assert.equal(total.worked, (10 + 8 + 5 + 6 + 3) * H);
  // Monday +1h and Tuesday -1h cancel out, and today's missing 3h are not counted yet.
  assert.equal(total.balance, 0);
});

test('a holiday on a planned day lowers the target by that day, and on a free day by nothing', () => {
  const off = (n) => ({ id: `d${n}`, name: 'Festival', kind: 'holiday', from: day(n), to: day(n), yearly: false });
  const sunday = sumUp(week(stateWith({ daysOff: [off(0)] }), msAt(day(0), 0)), day(0));
  assert.equal(sunday.target, 30 * H);
  assert.equal(sunday.saved, 10 * H);
  const friday = sumUp(week(stateWith({ daysOff: [off(5)] }), msAt(day(0), 0)), day(0));
  assert.equal(friday.target, 40 * H);
  assert.equal(friday.saved, 0);
});

test('working on a day off counts as extra', () => {
  const state = stateWith({ marks: { [day(1)]: 'vacation' }, days: { [day(1)]: [entry(9, 11)] } });
  const days = week(state, msAt(day(8), 0));
  assert.equal(days[1].target, 0);
  assert.equal(days[1].worked - days[1].target, 2 * H);
});

test('half a day off takes half of the day’s plan, and hours over the rest are extra', () => {
  const state = stateWith({ marks: { [day(1)]: 'vacation', [day(2)]: 'sick' }, halfDays: [day(1), day(2)], days: { [day(1)]: [entry(9, 13)] } });
  const days = week(state, msAt(day(8), 0));
  assert.deepEqual([days[1].target, days[1].saved, days[1].off.kind], [3.5 * H, 3.5 * H, 'vacation']);
  assert.equal(dayBalance(days[1], day(8)), 0.5 * H);
  assert.deepEqual([days[2].target, days[2].saved], [3 * H, 3 * H]);
  // Whole minutes, also for a plan of 5h 15m.
  state.plans[0].minutes = Array(7).fill(315);
  const [, odd] = week(state, msAt(day(8), 0));
  assert.deepEqual([odd.target, odd.saved], [157, 158]);
});

test('the month target adds up each planned day and is not four weeks of 40', () => {
  const { from, to } = monthRange('2026-12-10');
  const state = stateWith({ marks: { '2026-12-25': 'holiday', '2026-12-27': 'holiday' } });
  const total = sumUp(daysIn(state, TEAM, from, to, msAt(from, 0)), from);
  // December 2026 has 4 of each weekday, plus a fifth Tuesday, Wednesday and Thursday.
  const full = 4 * 40 + 3 * 6;
  assert.equal(total.target, (full - 10) * H); // Friday 25 is free anyway, Sunday 27 was 10h
});

test('days before someone started are not expected unless they add hours to them', () => {
  const state = stateWith({ startDate: day(4), days: { [day(0)]: [entry(8, 17)] } });
  const days = week(state, msAt(day(4), 8 * H));
  assert.deepEqual(days.map((d) => d.target / H), [10, 0, 0, 0, 6, 0, 5]);
  assert.equal(sumUp(days, day(4)).balance, -1 * H);
});

test('a new plan leaves earlier weeks as they were', () => {
  const first = [{ from: '2026-01-04', minutes: WEEK }];
  const eight = [8 * H, 8 * H, 8 * H, 8 * H, 8 * H, 0, 0];
  const plans = changePlan(first, SUN, eight);
  assert.equal(planOn(plans, addDays(SUN, -1)), 5 * H);
  assert.equal(planOn(plans, SUN), 8 * H);
  assert.equal(planOn(plans, '2025-06-01'), 10 * H, 'before the first plan, the first plan applies');
  assert.equal(changePlan(plans, SUN, WEEK).length, 2, 'changing twice on a day replaces the change');
});

test('a change to the plan replaces what has begun since, and leaves what is still to come', () => {
  const hours = (n) => Array(7).fill(n * H);
  const plans = [{ from: '2026-11-01', minutes: hours(8) }, { from: day(2), minutes: hours(7) }, { from: '2027-01-01', minutes: hours(6) }];
  const froms = (list) => list.map((p) => p.from);
  assert.deepEqual(froms(changePlan(plans, day(4), hours(5), day(4))), ['2026-11-01', day(2), day(4), '2027-01-01']);
  assert.deepEqual(froms(changePlan(plans, day(0), hours(5), day(4))), ['2026-11-01', day(0), '2027-01-01'], 'from a day in the past');
  assert.deepEqual(froms(changePlan(plans, '2026-12-20', hours(5), day(4))), ['2026-11-01', day(2), '2026-12-20', '2027-01-01'], 'from a day ahead');
  assert.deepEqual(changePlan(plans, '2027-01-01', hours(5), day(4)).at(-1), { from: '2027-01-01', minutes: hours(5) });
});

test('stopping the clock uses the times on the clock, to the minute', () => {
  const since = msAt(SUN, 9 * H + 12) + 40_000;
  const active = { day: SUN, in: 9 * H + 12, since };
  assert.deepEqual(finish(active, msAt(SUN, 13 * H + 1) + 10_000), { in: 9 * H + 12, out: 13 * H + 1 });
  assert.deepEqual(finish(active, since + 5_000), { in: 9 * H + 12, out: 9 * H + 12 }, 'under a minute is empty');
});

test('work past midnight belongs to the day it started', () => {
  const active = { day: SUN, in: 22 * H, since: msAt(SUN, 22 * H) };
  const done = finish(active, msAt(day(1), 1 * H + 30));
  assert.deepEqual(done, { in: 22 * H, out: 25 * H + 30 });
  const days = week(stateWith({ days: { [SUN]: [done] } }), msAt(day(1), 2 * H));
  assert.equal(days[0].worked, 3.5 * H);
  assert.equal(days[1].worked, 0);
});

test('if the device changes time zone while the clock runs, the real hours are kept', () => {
  // The wall clock says 4 hours have passed, but the running clock measured 5.
  const active = { day: SUN, in: 9 * H, since: msAt(SUN, 13 * H) - 5 * H * 60_000 };
  assert.equal(finish(active, msAt(SUN, 13 * H)).out, 14 * H);
});

test('a clock left running is noticed, but a long planned day is not', () => {
  const active = { day: SUN, in: 8 * H, since: msAt(SUN, 8 * H) };
  assert.equal(looksForgotten(active, 10 * H, msAt(SUN, 20 * H)), false);
  assert.equal(looksForgotten(active, 10 * H, msAt(SUN, 21 * H)), true);
  assert.equal(looksForgotten({ ...active, stillWorkingAt: msAt(SUN, 21 * H) }, 10 * H, msAt(SUN, 22 * H)), false);
  assert.equal(likelyEnd(active, 10 * H, msAt(day(1), 7 * H)), 18 * H);
  assert.equal(likelyEnd(active, 10 * H, msAt(SUN, 11 * H)), 11 * H, 'never later than now');
});

test('a clock left running for days counts as one day, and stopping it always asks', () => {
  const active = { day: SUN, in: 9 * H, since: msAt(SUN, 9 * H) };
  const now = msAt(day(4), 10 * H);
  const days = week(stateWith({ active }), now);
  assert.equal(days[0].worked, 24 * H);
  assert.equal(days[4].worked, 0);
  const stillWorking = { ...active, stillWorkingAt: now - 60_000 };
  assert.equal(looksForgotten(stillWorking, 10 * H, now), true);
});

test('“I’m still working”, said in the evening, no longer counts the next morning', () => {
  const active = { day: SUN, in: 9 * H, since: msAt(SUN, 9 * H) };
  const said = (at, now) => looksForgotten({ ...active, stillWorkingAt: at }, 10 * H, now);
  assert.equal(said(msAt(SUN, 23 * H), msAt(SUN, 24 * H - 1)), false);
  assert.equal(said(msAt(SUN, 23 * H), msAt(day(1), 1 * H)), false, 'midnight alone doesn’t ask again');
  assert.equal(said(msAt(SUN, 23 * H), msAt(day(1), 8 * H)), true);
  assert.equal(said(msAt(day(1), 8 * H), msAt(day(1), 8 * H + 20)), true, 'earlier versions let people say it the next day');
});

test('edited hours are checked for gaps, overlaps and the future', () => {
  const now = msAt(day(1), 16 * H);
  const state = stateWith({ days: { [day(0)]: [{ in: 22 * H, out: 26 * H }] } });
  const problems = (entries) => entryProblems(state, day(1), entries, now);
  assert.deepEqual(problems([entry(9, 12), entry(13, 16)]), [null, null]);
  assert.deepEqual(problems([entry(9, 12), entry(12, 13)]), [null, null], 'touching is fine');
  assert.deepEqual(problems([entry(9, 12), entry(11, 13)]), ['overlap', 'overlap']);
  assert.deepEqual(problems([entry(1, 5)]), ['overlap'], "last night's work ran until 02:00");
  assert.deepEqual(problems([entry(15, 17)]), ['future']);
  assert.deepEqual(problems([{ in: 9 * H, out: null }]), ['missing']);
  assert.deepEqual(problems([toEntry(9 * H, 9 * H)]), ['same']);
});

test('edited hours cannot overlap the running clock', () => {
  const now = msAt(SUN, 16 * H);
  const state = stateWith({ active: { day: SUN, in: 14 * H, since: msAt(SUN, 14 * H) } });
  assert.deepEqual(entryProblems(state, SUN, [entry(9, 12)], now), [null]);
  assert.deepEqual(entryProblems(state, SUN, [entry(9, 15)], now), ['overlap']);
  assert.deepEqual(entryProblems(state, SUN, [entry(9, 12)], now, 11 * H), ['overlap'], 'after moving the start back');
  assert.deepEqual(entryProblems(state, addDays(SUN, -1), [entry(9, 17)], now), [null], 'the day before is free');
});

test('a running clock’s start is checked like any other hours', () => {
  const now = msAt(day(1), 10 * H);
  const state = stateWith({ days: { [SUN]: [{ in: 21 * H, out: 26 * H }] }, active: { day: day(1), in: 9 * H, since: msAt(day(1), 9 * H) } });
  const problem = (start, entries = []) => clockProblem(state, day(1), { in: start, out: null }, entries, now);
  assert.equal(problem(1 * H), 'overlap', "last night's work ran until 02:00");
  assert.equal(problem(2 * H), null, 'touching is fine');
  assert.equal(problem(7 * H, [entry(6, 8)]), 'overlap');
  assert.equal(problem(8 * H, [entry(6, 8)]), null);
  assert.equal(problem(10 * H), null, 'just now');
  assert.equal(problem(11 * H), 'future');
  assert.equal(problem(null), 'missing');
});

test('a start later than now means last night, unless that would be too long ago', () => {
  const starts = (start, now) => startsLastNight(day(1), start, 8 * H, msAt(day(1), now));
  assert.equal(starts(22 * H, 1 * H), true);
  assert.equal(starts(1 * H, 1 * H), false);
  assert.equal(starts(30, 1 * H), false);
  assert.equal(starts(11 * H, 10 * H), false, 'that would be 23 hours');
  assert.equal(starts(null, 1 * H), false);
});

test('hours that overlap a clock from an earlier day say so', () => {
  const state = stateWith({ active: { day: SUN, in: 21 * H, since: msAt(SUN, 21 * H) } });
  const now = msAt(day(1), 7 * H);
  assert.deepEqual(entryProblems(state, day(1), [entry(5, 6)], now), ['clockRunning']);
  assert.deepEqual(entryProblems(state, SUN, [toEntry(20 * H, 22 * H)], now), ['overlap'], 'the clock is in that day’s dialog');
});

test('an end that hasn’t come yet is either too late or before the start', () => {
  const problem = (start, end, now) => entryProblems(stateWith(), SUN, [toEntry(start * H, end * H)], now)[0];
  assert.equal(problem(9, 8.5, msAt(SUN, 10 * H)), 'backwards');
  assert.equal(problem(9, 11, msAt(SUN, 10 * H)), 'future');
  assert.equal(problem(11, 8, msAt(SUN, 10 * H)), 'future', 'the start hasn’t come either');
  assert.equal(problem(9, 0, msAt(SUN, 10 * H)), 'future', 'midnight');
  assert.equal(problem(21, 8, msAt(day(1), 7 * H)), 'future', 'a night shift that isn’t over');
});

test('very long hours are asked about, unless a day that long is planned', () => {
  assert.equal(isVeryLong({ in: 9 * H, out: 29 * H }, 8 * H), true);
  assert.equal(isVeryLong({ in: 9 * H, out: 25 * H }, 8 * H), false);
  assert.equal(isVeryLong({ in: 8 * H, out: 31 * H }, 24 * H), false);
  assert.equal(isVeryLong({ in: 9 * H, out: null }, 8 * H), false);
});

test('an end before the start means the next day', () => {
  assert.deepEqual(toEntry(22 * H, 2 * H), { in: 22 * H, out: 26 * H });
  assert.deepEqual(toEntry(9 * H, 17 * H), { in: 9 * H, out: 17 * H });
});

test('local day and time round-trip', () => {
  const ms = msAt(SUN, 9 * H + 5);
  assert.equal(dayOf(ms), SUN);
});

test('a day can be over or under its plan once it’s over, and only over before that', () => {
  const d = (worked, target, date) => ({ day: date, worked, target });
  assert.equal(dayBalance(d(7 * H, 8 * H, day(1)), day(2)), -H);
  assert.equal(dayBalance(d(9 * H, 8 * H, day(1)), day(2)), H);
  assert.equal(dayBalance(d(7 * H, 8 * H, day(2)), day(2)), 0, 'today isn’t over');
  assert.equal(dayBalance(d(9 * H, 8 * H, day(2)), day(2)), H);
  assert.equal(dayBalance(d(0, 8 * H, day(3)), day(2)), 0);
});

test('a night shift that is still running counts like today: not behind, and a workday that is left', () => {
  // Tuesday 22:00, looked at on Wednesday 02:00, with Sunday and Monday as planned.
  const state = stateWith({
    days: { [day(0)]: [entry(8, 18)], [day(1)]: [entry(9, 16)] },
    active: { day: day(2), in: 22 * H, since: msAt(day(2), 22 * H) },
  });
  const now = msAt(day(3), 2 * H);
  const days = week(state, now);
  assert.equal(days[2].worked, 4 * H);
  assert.equal(dayBalance(days[2], day(3)), 0);
  assert.equal(sumUp(days, day(3)).balance, 0);
  // 2h of Tuesday, 6h on Wednesday and Thursday, 5h on Saturday.
  assert.deepEqual(stillToWork(days, day(3)), { left: 19 * H, workdays: 4, perDay: 285 });
  assert.equal(dayBalance(week(state, msAt(day(3), 5 * H))[2], day(3)), H, 'over its plan it counts, as it does today');
});

test('what is left of a period is spread over the workdays that are left, today included', () => {
  // Wednesday noon: 10h, 7h and 3h done, then 6h on Wednesday and Thursday and 5h on Saturday.
  const state = stateWith({ days: { [day(0)]: [entry(8, 18)], [day(1)]: [entry(9, 16)], [day(2)]: [entry(9, 12)] } });
  const now = msAt(day(3), 12 * H);
  assert.deepEqual(stillToWork(week(state, now), day(3)), { left: 20 * H, workdays: 3, perDay: 400 });

  state.marks = { [day(4)]: 'sick' };
  assert.deepEqual(stillToWork(week(state, now), day(3)), { left: 14 * H, workdays: 2, perDay: 7 * H }, 'without a day off');

  state.days[day(3)] = [entry(8, 12), entry(13, 15)];
  assert.deepEqual(stillToWork(week(state, now), day(3)), { left: 8 * H, workdays: 1, perDay: 8 * H }, 'today’s plan is done');
});

test('nothing is left once the plan is reached, or when no workday is left', () => {
  const ahead = stateWith({ days: { [day(0)]: [entry(0, 24)], [day(1)]: [entry(0, 20)] } });
  assert.equal(stillToWork(week(ahead, msAt(day(2), 0)), day(2)).left, 0);
  const behind = stillToWork(week(stateWith({ days: { [day(0)]: [entry(8, 18)] } }), msAt(day(7), 0)), day(7));
  assert.deepEqual(behind, { left: 30 * H, workdays: 0, perDay: 0 });
});

test('the average day only counts days with hours', () => {
  const state = stateWith({ days: { [day(0)]: [entry(8, 18)], [day(1)]: [entry(9, 13), entry(14, 17)] } });
  assert.deepEqual(averageDay(week(state, msAt(day(8), 0))), { days: 2, minutes: 510 });
  assert.deepEqual(averageDay(week(stateWith(), msAt(day(8), 0))), { days: 0, minutes: 0 });
});

test('the usual start is the middle of the last ten, to five minutes, once there are three', () => {
  const starting = (...minutes) => stateWith({ days: Object.fromEntries(minutes.map((start, i) => [day(i), [{ in: start, out: start + H }]])) });
  assert.equal(usualStart(starting(9 * H, 9 * H)), null);
  // One late morning doesn't move it.
  assert.equal(usualStart(starting(543, 13 * H, 541)), 545);
  // Someone who used to start at 7 and has started at 9 for ten days usually starts at 9.
  assert.equal(usualStart(starting(...Array(20).fill(7 * H), ...Array(10).fill(9 * H))), 9 * H);
  assert.equal(usualStart(starting(8 * H, 9 * H, 10 * H, 11 * H), day(3)), 9 * H, 'not from the day that is being corrected');
});
