import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowanceOn, changeAllowance, daysIn, sumUp, vacationDaysUsed, withFreeTime,
} from '../app/js/hours.js';
import { cleanState, fillNewRules, fromBackup, newState, toBackup } from '../app/js/store.js';
import { readTeam } from '../app/js/team.js';
import { duration, standing } from '../app/js/words.js';

const H = 60;
// Sunday 10h, Monday 7h, Tuesday to Thursday 6h, Friday off, Saturday 5h. 10 vacation days, 4 free hours.
const TEAM = {
  weekStart: 0, minutes: [10 * H, 7 * H, 6 * H, 6 * H, 6 * H, 0, 5 * H], festivals: {}, holidays: [], vacationDays: 10, freeMinutes: 4 * H,
};
const stateWith = (changes = {}) => ({ ...newState(TEAM, '2026-01-01'), ...changes });
const vacation = (from, to, more = {}) => ({ id: from, name: 'Trip', kind: 'vacation', from, to, yearly: false, ...more });
const balance = (minutes) => ({ worked: 0, target: 0, saved: 0, balance: minutes });

test('vacation days: only days with planned hours count', () => {
  // Sunday 6 to Saturday 12 December 2026, where Friday the 11th has no planned hours.
  const state = stateWith({ daysOff: [vacation('2026-12-06', '2026-12-12')] });
  assert.equal(vacationDaysUsed(state, TEAM, 2026), 6);
  assert.equal(vacationDaysUsed(state, TEAM, 2027), 0);
});

test('vacation days: the ones taken so far, apart from the ones coming up', () => {
  const state = stateWith({ daysOff: [vacation('2026-12-06', '2026-12-12')] });
  assert.equal(vacationDaysUsed(state, TEAM, 2026, '2026-12-05'), 0);
  assert.equal(vacationDaysUsed(state, TEAM, 2026, '2026-12-08'), 3);
});

test('vacation days: holidays, sick days and workdays inside a vacation cost nothing', () => {
  const team = { ...TEAM, holidays: [{ name: 'Office closed', from: '2026-12-08', to: '2026-12-08' }] };
  const state = stateWith({
    daysOff: [vacation('2026-12-06', '2026-12-10')],
    marks: { '2026-12-09': 'sick', '2026-12-10': 'work', '2026-12-14': 'vacation' },
  });
  // Sunday the 6th and Monday the 7th of the trip, and Monday the 14th marked on its own.
  assert.equal(vacationDaysUsed(state, team, 2026), 3);
});

test('vacation days: half a day costs half a day, and half a sick day nothing', () => {
  const state = stateWith({
    daysOff: [vacation('2026-12-06', '2026-12-07')],
    marks: { '2026-12-07': 'vacation', '2026-12-08': 'vacation', '2026-12-09': 'sick' },
    halfDays: ['2026-12-07', '2026-12-08', '2026-12-09'],
  });
  // Sunday, half of Monday inside the trip, and half of Tuesday.
  assert.equal(vacationDaysUsed(state, TEAM, 2026), 2);
});

test('vacation days: a holiday or sick leave the person adds is not vacation', () => {
  const state = stateWith({
    daysOff: [
      vacation('2026-04-13', '2026-04-14', { id: 'national', name: 'National day', kind: 'holiday', yearly: true }),
      vacation('2026-03-02', '2026-03-03', { id: 'flu', name: 'Flu', kind: 'sick' }),
    ],
  });
  assert.equal(vacationDaysUsed(state, TEAM, 2026), 0);
});

test('vacation days: a holiday or sick day the person adds inside their own vacation costs nothing', () => {
  // Sunday 20 to Thursday 24 December 2026: five workdays, and the 22nd is something else.
  const trip = vacation('2026-12-20', '2026-12-24');
  for (const other of [
    vacation('2026-12-22', '2026-12-22', { name: 'Flu', kind: 'sick' }),
    vacation('2026-12-22', '2026-12-22', { name: 'National day', kind: 'holiday', yearly: true }),
  ]) {
    for (const daysOff of [[trip, other], [other, trip]]) {
      const state = stateWith({ daysOff });
      assert.equal(vacationDaysUsed(state, TEAM, 2026), 4, other.name);
      const [day] = daysIn(state, TEAM, '2026-12-22', '2026-12-22', 0);
      assert.equal(day.off.name, other.name);
    }
  }
  // A holiday also wins over being sick on it.
  const [flu, national] = [vacation('2026-12-21', '2026-12-23', { name: 'Flu', kind: 'sick' }), vacation('2026-12-22', '2026-12-22', { name: 'National day', kind: 'holiday' })];
  const [day] = daysIn(stateWith({ daysOff: [flu, national] }), TEAM, '2026-12-22', '2026-12-22', 0);
  assert.equal(day.off.name, 'National day');
});

test('vacation days: a yearly vacation counts in every year from its first', () => {
  // 3 and 4 August: Monday and Tuesday in 2026, Tuesday and Wednesday in 2027, Thursday and Friday in 2028.
  const state = stateWith({ daysOff: [vacation('2026-08-03', '2026-08-04', { yearly: true })] });
  assert.equal(vacationDaysUsed(state, TEAM, 2025), 0);
  assert.equal(vacationDaysUsed(state, TEAM, 2026), 2);
  assert.equal(vacationDaysUsed(state, TEAM, 2027), 2);
  assert.equal(vacationDaysUsed(state, TEAM, 2028), 1);
});

test('free hours cover a month’s shortfall up to their size', () => {
  assert.deepEqual(withFreeTime(balance(-3 * H), 4 * H), { ...balance(0), free: 4 * H, freeUsed: 3 * H });
  assert.deepEqual(withFreeTime(balance(-4 * H), 4 * H), { ...balance(0), free: 4 * H, freeUsed: 4 * H });
  assert.deepEqual(withFreeTime(balance(-5 * H), 4 * H), { ...balance(-H), free: 4 * H, freeUsed: 4 * H });
  assert.deepEqual(withFreeTime(balance(2 * H), 4 * H), { ...balance(2 * H), free: 4 * H, freeUsed: 0 });
  assert.deepEqual(withFreeTime(balance(-H), 0), { ...balance(-H), free: 0, freeUsed: 0 });
  assert.deepEqual(withFreeTime(balance(-H)), { ...balance(-H), free: 0, freeUsed: 0 });
});

test('free hours: how a month reads', () => {
  assert.equal(standing(withFreeTime(balance(-3 * H), 4 * H), false), 'On plan, 3h of 4h free hours used');
  assert.equal(standing(withFreeTime(balance(-3 * H), 4 * H), true), 'Plan met, 3h of 4h free hours used');
  assert.equal(standing(withFreeTime(balance(-5 * H), 4 * H), false), '1h behind plan, after 4h of free hours');
  assert.equal(standing(withFreeTime(balance(-5 * H), 4 * H), true), '1h under plan, after 4h of free hours');
  assert.equal(standing(withFreeTime(balance(90), 4 * H), false), `${duration(90)} ahead of plan`);
  assert.equal(standing(withFreeTime(balance(0), 4 * H), false), 'On plan');
  assert.equal(standing(withFreeTime(balance(-H), 0), false), '1h behind plan');
});

test('free hours over a real week: leaving early on two days', () => {
  // Sunday 6 to Wednesday 9 December 2026, looked at on Thursday: 1h short on Sunday, 1h 30m on Tuesday.
  const days = {
    '2026-12-06': [{ in: 8 * H, out: 17 * H }],
    '2026-12-07': [{ in: 8 * H, out: 15 * H }],
    '2026-12-08': [{ in: 8 * H, out: 12 * H + 30 }],
    '2026-12-09': [{ in: 8 * H, out: 14 * H }],
  };
  const now = new Date(2026, 11, 10, 9).getTime();
  const total = withFreeTime(sumUp(daysIn(stateWith({ days }), TEAM, '2026-12-06', '2026-12-09', now), '2026-12-10'), 4 * H);
  assert.equal(total.balance, 0);
  assert.equal(total.freeUsed, 2 * H + 30);
});

test('new people start with the team’s vacation days and free hours', () => {
  const state = cleanState(newState(TEAM, '2026-01-01'));
  assert.equal(state.vacationDays, 10);
  assert.equal(state.freeMinutes, 4 * H);
  assert.throws(() => cleanState({ ...state, vacationDays: -1 }), /vacation days/);
  assert.throws(() => cleanState({ ...state, freeMinutes: 1.5 }), /free hours/);
});

test('data and backups saved before vacation days and free hours get the team’s values', () => {
  const old = newState(TEAM, '2026-01-01');
  delete old.vacationDays;
  delete old.freeMinutes;
  const loaded = cleanState(old);
  assert.equal('vacationDays' in loaded || 'freeMinutes' in loaded, false);
  fillNewRules(loaded, TEAM);
  assert.deepEqual([loaded.vacationDays, loaded.freeMinutes], [10, 4 * H]);

  const restored = fromBackup(toBackup(old, '2026-12-13T10:00:00.000Z'));
  fillNewRules(restored, TEAM);
  assert.deepEqual([restored.vacationDays, restored.freeMinutes], [10, 4 * H]);
});

test('a 0 someone chose is kept when the team’s values are filled in', () => {
  const chosen = cleanState({ ...newState(TEAM, '2026-01-01'), vacationDays: 0, freeMinutes: 0 });
  fillNewRules(chosen, TEAM);
  assert.deepEqual([chosen.vacationDays, chosen.freeMinutes], [0, 0]);
});

test('new free hours count from this month on, and new vacation days from this year on', () => {
  const state = stateWith();
  changeAllowance(state, 'freeMinutes', 2 * H, '2026-12-17');
  changeAllowance(state, 'freeMinutes', 0, '2026-12-18');
  changeAllowance(state, 'vacationDays', 15, '2026-12-17');
  assert.deepEqual([state.freeMinutes, state.vacationDays], [0, 15]);
  const free = (day) => allowanceOn(state, 'freeMinutes', day);
  assert.deepEqual(['2026-01-01', '2026-11-30', '2026-12-01', '2027-05-01'].map(free), [4 * H, 4 * H, 0, 0]);
  changeAllowance(state, 'freeMinutes', 3 * H, '2027-02-01');
  assert.deepEqual(['2026-11-30', '2026-12-01', '2027-01-31', '2027-02-01'].map(free), [4 * H, 0, 0, 3 * H]);
  assert.deepEqual(['2025-06-01', '2026-01-01', '2027-06-01'].map((day) => allowanceOn(state, 'vacationDays', day)), [10, 15, 15]);

  const untouched = stateWith();
  changeAllowance(untouched, 'freeMinutes', 4 * H, '2026-12-17');
  assert.deepEqual(untouched, stateWith(), 'choosing the same again records nothing');
});

test('earlier vacation days and free hours are saved, and data without them still loads', () => {
  const state = stateWith();
  assert.equal('earlier' in cleanState(state), false);
  changeAllowance(state, 'freeMinutes', 0, '2026-12-17');
  assert.deepEqual(cleanState(state), state);
  assert.deepEqual(fromBackup(toBackup(state, '2026-12-17T10:00:00.000Z')), state);
  assert.throws(() => cleanState({ ...state, earlier: { freeMinutes: [{ before: 'soon', value: 1 }] } }), /earlier/);
  assert.throws(() => cleanState({ ...state, earlier: { vacationDays: [{ before: '2026-01-01', value: 99 }] } }), /earlier/);
});

test('team.json: vacation days and free hours, and mistakes in them', () => {
  const good = readTeam({ vacationDaysPerYear: 10, freeHoursPerMonth: 4.5 });
  assert.deepEqual(good.problems, []);
  assert.deepEqual([good.team.vacationDays, good.team.freeMinutes], [10, 270]);
  const bad = readTeam({ vacationDaysPerYear: 2.5, freeHoursPerMonth: 'four' });
  assert.equal(bad.problems.length, 2);
  assert.deepEqual([bad.team.vacationDays, bad.team.freeMinutes], [0, 0]);
  assert.deepEqual(readTeam({}).team.vacationDays, 0);
});
