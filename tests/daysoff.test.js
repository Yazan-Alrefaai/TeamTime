import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { appliedDaysOff, daysOffByDay, festivalDates, listDaysOff, nextFestival, ownOutside } from '../app/js/daysoff.js';
import { newState } from '../app/js/store.js';
import { readTeam } from '../app/js/team.js';

const TEAM = { weekStart: 0, minutes: [600, 420, 360, 360, 360, 0, 300], festivals: {}, holidays: [] };
const stateWith = (changes = {}) => ({ ...newState(TEAM, '2026-01-01'), ...changes });
const on = (id, year) => festivalDates(year).filter((f) => f.id === id).map((f) => f.day);

test('Easter matches published dates', () => {
  // Compared with the tables on almanac.com
  assert.deepEqual([2026, 2027, 2028, 2029, 2030].flatMap((y) => on('easter-western', y)),
    ['2026-04-05', '2027-03-28', '2028-04-16', '2029-04-01', '2030-04-21']);
  assert.deepEqual([2026, 2027, 2028, 2029, 2030].flatMap((y) => on('easter-orthodox', y)),
    ['2026-04-12', '2027-05-02', '2028-04-16', '2029-04-08', '2030-04-28']);
});

test('Islamic festivals follow the Umm al-Qura calendar', () => {
  assert.deepEqual(on('eid-al-fitr', 2026), ['2026-03-20']);
  assert.deepEqual(on('eid-al-fitr', 2027), ['2027-03-09']);
  assert.deepEqual(on('eid-al-adha', 2027), ['2027-05-16']);
  assert.equal(on('eid-al-fitr', 2033).length, 2, 'the Islamic year is shorter, so 2033 has two');
});

test('the next festival is found across years', () => {
  assert.equal(nextFestival('new-year', '2026-12-10').day, '2027-01-01');
  assert.equal(nextFestival('christmas', '2026-12-25').day, '2026-12-25');
  assert.equal(nextFestival('eid-al-adha', '2026-12-10').day, '2027-05-16');
});

test('a festival lasts as many days as the person set', () => {
  const state = stateWith({ festivals: { 'eid-al-fitr': 3 } });
  const days = daysOffByDay(state, TEAM, '2027-03-01', '2027-03-31');
  assert.deepEqual([...days.keys()], ['2027-03-09', '2027-03-10', '2027-03-11']);
});

test('a festival can be moved or removed for one year only', () => {
  const base = { festivals: { 'eid-al-fitr': 3 } };
  const moved = stateWith({ ...base, changes: { 'eid-al-fitr@1448': { from: '2027-03-10', to: '2027-03-12' } } });
  assert.deepEqual([...daysOffByDay(moved, TEAM, '2027-03-01', '2027-03-31').keys()], ['2027-03-10', '2027-03-11', '2027-03-12']);
  const removed = stateWith({ ...base, changes: { 'eid-al-fitr@1448': null } });
  assert.equal(listDaysOff(removed, TEAM, '2027-01-01', '2027-12-31').length, 0);
  assert.equal(listDaysOff(removed, TEAM, '2027-01-01', '2027-12-31', { withRemoved: true })[0].removed, true);
  assert.equal(listDaysOff(removed, TEAM, '2028-01-01', '2028-12-31').length, 1, 'next year is untouched');
});

test('a holiday moved over New Year still shows up', () => {
  const state = stateWith({ festivals: { 'new-year': 1 }, changes: { 'new-year@2027': { from: '2026-12-31', to: '2026-12-31' } } });
  assert.deepEqual([...daysOffByDay(state, TEAM, '2026-12-01', '2026-12-31').keys()], ['2026-12-31']);
});

test('team holidays: one date, a range, and every year', () => {
  const { team, problems } = readTeam({
    holidays: [
      { name: 'Office move', from: '2027-02-01' },
      { name: 'Summer closing', from: '2027-08-01', to: '2027-08-05' },
      { name: 'Founding day', everyYear: '04-17' },
    ],
  });
  assert.deepEqual(problems, []);
  const list = listDaysOff(stateWith(), team, '2027-01-01', '2027-12-31');
  assert.deepEqual(list.map((d) => [d.name, d.from, d.to]), [
    ['Office move', '2027-02-01', '2027-02-01'],
    ['Founding day', '2027-04-17', '2027-04-17'],
    ['Summer closing', '2027-08-01', '2027-08-05'],
  ]);
  assert.equal(listDaysOff(stateWith(), team, '2029-01-01', '2029-12-31').length, 1);
});

test('a skipped holiday keeps its name on a day the person still marks as a holiday', () => {
  const { team } = readTeam({ holidays: [{ name: 'Founding day', from: '2026-12-07' }] });
  const state = stateWith({
    festivals: { christmas: 1 },
    changes: { 'christmas@2026': null, 'team:Founding day@2026-12-07': null },
    marks: { '2026-12-25': 'holiday', '2026-12-07': 'holiday', '2026-12-08': 'holiday' },
  });
  const list = listDaysOff(state, team, '2026-12-01', '2026-12-31');
  assert.deepEqual(list.map((d) => [d.key, d.festival, d.name]), [
    ['mark:2026-12-07', undefined, 'Founding day'], ['mark:2026-12-08', undefined, undefined], ['mark:2026-12-25', 'christmas', undefined],
  ]);
  const asSick = { ...state, marks: { '2026-12-25': 'sick' } };
  assert.equal(listDaysOff(asSick, team, '2026-12-01', '2026-12-31')[0].festival, undefined);
});

test('days off that apply: not one the person works through, and only one for each day', () => {
  const base = { festivals: { christmas: 1, 'eid-al-fitr': 3 } };
  const keys = (changes, from = '2026-12-01', to = '2026-12-31') => appliedDaysOff(stateWith({ ...base, ...changes }), TEAM, from, to).map((d) => d.key);
  assert.deepEqual(keys({}), ['christmas@2026']);
  assert.deepEqual(keys({ marks: { '2026-12-25': 'work' } }), []);
  assert.deepEqual(keys({ marks: { '2026-12-25': 'vacation' } }), ['mark:2026-12-25']);
  assert.deepEqual(keys({ marks: { '2027-03-10': 'work' } }, '2027-03-01', '2027-03-31'), ['eid-al-fitr@1448'], 'the other two days still apply');
});

test('own days off outside a period are found without going through all the years between', () => {
  const off = (id, from, to, yearly = false) => ({ id, name: id, kind: 'vacation', from, to, yearly });
  const state = stateWith({
    festivals: { 'new-year': 1 },
    daysOff: [
      off('typo', '9062-06-01', '9062-06-02'), off('inside', '2026-06-01', '2026-06-02'), off('old', '2023-06-01', '2023-06-02'),
      off('later yearly', '2029-06-01', '2029-06-01', true), off('old yearly', '2020-06-01', '2020-06-01', true), off('over the edge', '2027-12-30', '2028-01-02'),
    ],
    marks: { '2030-01-01': 'sick', '2030-01-02': 'work' },
  });
  assert.deepEqual(ownOutside(state, '2025-01-01', '2027-12-31').map((d) => d.key),
    ['own:old', 'own:later yearly@2029', 'mark:2030-01-01', 'own:typo']);
});

test('own days off can repeat every year, from the first year on', () => {
  const state = stateWith({
    daysOff: [{ id: 'a', name: 'Anniversary', kind: 'holiday', from: '2026-12-30', to: '2027-01-02', yearly: true }],
  });
  assert.deepEqual([...daysOffByDay(state, TEAM, '2028-12-29', '2029-01-05').keys()],
    ['2028-12-30', '2028-12-31', '2029-01-01', '2029-01-02']);
  assert.equal(daysOffByDay(state, TEAM, '2025-12-01', '2025-12-31').size, 0);
});

test('marking one day wins over a festival or a vacation', () => {
  const state = stateWith({ festivals: { 'eid-al-fitr': 3 }, marks: { '2027-03-10': 'work', '2027-03-11': 'sick' } });
  const days = daysOffByDay(state, TEAM, '2027-03-08', '2027-03-12');
  assert.deepEqual([...days].map(([day, d]) => [day, d.kind]), [['2027-03-11', 'sick'], ['2027-03-09', 'holiday']]);
});

test('the published team.json has no mistakes', () => {
  const { team, problems } = readTeam(JSON.parse(readFileSync(new URL('../app/team.json', import.meta.url), 'utf8')));
  assert.deepEqual(problems, [], 'fix app/team.json');
  assert.ok(team.minutes.reduce((a, b) => a + b) > 0, 'app/team.json plans no hours');
});

test('mistakes in team.json are reported and the rest still works', () => {
  const { team, problems } = readTeam({
    weekStartsOn: 'Sunday',
    hoursPerDay: { monday: '8', tuesday: 8, funday: 3 },
    festivals: { 'eid-al-fitr': 3, easter: 1 },
    holidays: [{ name: 'Bad', from: '2027-02-30' }, { from: '2027-01-01' }, { name: 'Good', from: '2027-01-02' }],
  });
  assert.equal(problems.length, 6);
  assert.equal(team.minutes[2], 480);
  assert.deepEqual(team.festivals, { 'eid-al-fitr': 3 });
  assert.deepEqual(team.holidays, [{ name: 'Good', from: '2027-01-02', to: '2027-01-02' }]);
  assert.equal(readTeam(null).problems.length, 1);
});
