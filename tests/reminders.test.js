import assert from 'node:assert/strict';
import { test } from 'node:test';
import { msAt } from '../app/js/dates.js';
import { dueReminder } from '../app/js/reminders.js';
import { newState } from '../app/js/store.js';

const H = 60;
const TEAM = { weekStart: 0, minutes: [8 * H, 8 * H, 8 * H, 8 * H, 8 * H, 0, 0], festivals: {}, holidays: [] };
const TODAY = '2026-12-17';
const usual = { in: 9 * H, out: 17 * H };
const stateWith = (changes) => ({
  ...newState(TEAM, '2026-12-01'),
  days: { '2026-12-14': [usual], '2026-12-15': [usual], '2026-12-16': [usual] },
  ...changes,
});
const at = (state, minutes, day = TODAY) => dueReminder(state, TEAM, msAt(day, minutes));
const clock = (start, day = TODAY) => ({ day, in: start, since: msAt(day, start) });

test('stop: when the day’s hours are done, not before', () => {
  const state = stateWith({ active: clock(9 * H) });
  assert.equal(at(state, 17 * H - 1), null);
  assert.deepEqual(at(state, 17 * H), { kind: 'stop', id: `stop ${state.active.since}`, minutes: 8 * H });
  assert.equal(at(state, 18 * H).id, at(state, 17 * H).id, 'the same one later');
});

test('stop: earlier hours of the same day count', () => {
  const state = stateWith({ active: clock(13 * H) });
  state.days[TODAY] = [{ in: 8 * H, out: 12 * H }];
  assert.equal(at(state, 17 * H - 1), null);
  assert.equal(at(state, 17 * H).kind, 'stop');
});

test('stop: not for someone who started again after their hours were done', () => {
  const state = stateWith({ active: clock(18 * H) });
  state.days[TODAY] = [usual];
  assert.equal(at(state, 19 * H), null);
});

test('stop: a day without planned work has no end', () => {
  const friday = '2026-12-18';
  assert.equal(at(stateWith({ active: clock(9 * H, friday) }), 20 * H, friday), null);
});

test('start: 15 minutes after the usual time, on a workday without hours', () => {
  const state = stateWith();
  assert.equal(at(state, 9 * H + 14), null);
  assert.deepEqual(at(state, 9 * H + 15), { kind: 'start', id: `start ${TODAY}`, time: 9 * H });
  assert.equal(at(state, 17 * H), null, 'the day is gone');
});

test('start: not on a day off, without a usual time, or once there are hours', () => {
  assert.equal(at(stateWith({ marks: { [TODAY]: 'vacation' } }), 10 * H), null);
  assert.equal(at(stateWith({ days: { '2026-12-16': [usual] } }), 10 * H), null);
  const state = stateWith();
  state.days[TODAY] = [{ in: 8 * H, out: 8 * H + 30 }];
  assert.equal(at(state, 10 * H), null);
  assert.equal(at(stateWith(), 10 * H, '2026-12-18'), null, 'Friday');
});
