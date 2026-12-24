import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays } from '../app/js/dates.js';
import { allowanceOn, planOn } from '../app/js/hours.js';
import { applyRules, holidayEntries, readRules, rulesInLink, rulesLink, rulesOf, usesRules } from '../app/js/rules.js';
import { cleanState, newState } from '../app/js/store.js';

const H = 60;
// Sunday 10h, Monday 7h, Tuesday to Thursday 6h, Friday off, Saturday 5h.
const TEAM = {
  weekStart: 0,
  minutes: [10 * H, 7 * H, 6 * H, 6 * H, 6 * H, 0, 5 * H],
  festivals: { 'eid-al-fitr': 3, 'eid-al-adha': 4, christmas: 1 },
  holidays: [],
  vacationDays: 10,
  freeMinutes: 4 * H,
};
const TODAY = '2026-12-13'; // a Sunday
const BASE = 'https://example.github.io/TeamTime/';
const off = (from, to, kind, more = {}) => ({ id: `${kind}-${from}`, name: `${kind} ${from}`, kind, from, to, yearly: false, ...more });
const hashOf = (state) => new URL(rulesLink(rulesOf(state, TODAY), BASE)).hash;

test('a link carries the rules and nothing personal', () => {
  const state = {
    ...newState(TEAM, '2026-01-04'),
    name: 'Sami',
    days: { '2026-12-06': [{ in: 480, out: 1080 }] },
    daysOff: [
      off('2026-08-03', '2026-08-07', 'vacation', { name: 'Family trip' }),
      off('2026-03-02', '2026-03-02', 'sick', { name: 'Flu' }),
      off('2026-05-25', '2026-05-25', 'holiday', { name: 'Independence Day', yearly: true }),
      off('2027-01-04', '2027-01-06', 'holiday', { name: 'المكتب مغلق' }),
      off('2026-06-01', '2026-06-01', 'holiday', { name: 'Already over' }),
    ],
  };
  const link = rulesLink(rulesOf(state, TODAY), BASE);
  assert.ok(link.startsWith(`${BASE}#rules=`));
  assert.ok(link.length < 800, `${link.length} characters`);
  const { raw, team } = rulesInLink(new URL(link).hash);
  assert.deepEqual(team, {
    ...TEAM,
    holidays: [
      { name: 'Independence Day', everyYear: '05-25', days: 1 },
      { name: 'المكتب مغلق', from: '2027-01-04', to: '2027-01-06' },
    ],
  });
  assert.deepEqual(Object.keys(raw), ['weekStartsOn', 'hoursPerDay', 'vacationDaysPerYear', 'freeHoursPerMonth', 'festivals', 'holidays']);
  const text = JSON.stringify(raw);
  for (const personal of ['Sami', 'Family trip', 'Flu', 'Already over']) assert.equal(text.includes(personal), false, personal);
});

test('a holiday without a name gets one, so the link can still be read', () => {
  const state = { ...newState(TEAM, TODAY), daysOff: [off('2027-02-01', '2027-02-01', 'holiday', { name: '' })] };
  assert.equal(rulesInLink(hashOf(state)).team.holidays[0].name, 'Holiday');
});

test('a link the app makes can always be read, whatever holidays are in it', () => {
  const daysOff = [
    off('2027-07-01', '2027-08-04', 'holiday', { name: 'Summer closing' }),
    off('2026-01-10', '2026-02-13', 'holiday', { name: 'Winter closing', yearly: true }),
  ];
  const state = { ...newState(TEAM, TODAY), daysOff };
  const { team } = rulesInLink(hashOf(state));
  // One holiday in a link is 30 days at most, so longer ones go in parts.
  assert.deepEqual(team.holidays, [
    { name: 'Summer closing', from: '2027-07-01', to: '2027-07-30' },
    { name: 'Summer closing', from: '2027-07-31', to: '2027-08-04' },
    { name: 'Winter closing', everyYear: '01-10', days: 30 },
    { name: 'Winter closing', everyYear: '02-09', days: 5 },
  ]);
  assert.equal(usesRules(state, team, TODAY), true, 'the sender has all of it already');
  const shorter = [off('2027-07-01', '2027-07-31', 'holiday')];
  assert.deepEqual(holidayEntries(team, TODAY, shorter).map((d) => d.from), ['2027-07-31', '2027-01-10', '2027-02-09']);

  const many = Array.from({ length: 101 }, (_, i) => off(addDays('2027-01-01', i), addDays('2027-01-01', i), 'holiday'));
  assert.equal(rulesInLink(hashOf({ ...state, daysOff: many })).team.holidays.length, 100);
});

test('links without rules, and links whose rules can’t be read', () => {
  assert.equal(rulesInLink(''), null);
  assert.equal(rulesInLink('#month'), null);
  // Cut short, for example by a chat app.
  assert.throws(() => rulesInLink(hashOf(newState(TEAM, TODAY)).slice(0, 60)));
  assert.throws(() => rulesInLink('#rules=bm90IGpzb24'), SyntaxError);
  assert.throws(() => rulesInLink(new URL(rulesLink({ hoursPerDay: { sunday: 30 } }, BASE)).hash), /hoursPerDay/);
  const flood = Array.from({ length: 101 }, (_, i) => ({ name: `Day ${i}`, from: '2027-03-01' }));
  assert.throws(() => readRules({ holidays: flood }), /100 holidays/);
});

test('a link’s holidays become the person’s own, without ones already over or already there', () => {
  const team = {
    ...TEAM,
    holidays: [
      { name: 'Independence Day', everyYear: '05-25', days: 1 },
      { name: 'Leap day', everyYear: '02-29', days: 1 },
      { name: 'Office closed', from: '2027-01-04', to: '2027-01-06' },
      { name: 'Long gone', from: '2026-01-04', to: '2026-01-04' },
    ],
  };
  // Yearly ones start at their next date: this year's 25 May is over, and 2028 is the next leap year.
  assert.deepEqual(holidayEntries(team, TODAY).map(({ id, ...rest }) => rest), [
    { name: 'Independence Day', kind: 'holiday', from: '2027-05-25', to: '2027-05-25', yearly: true },
    { name: 'Leap day', kind: 'holiday', from: '2028-02-29', to: '2028-02-29', yearly: true },
    { name: 'Office closed', kind: 'holiday', from: '2027-01-04', to: '2027-01-06', yearly: false },
  ]);
  const mine = [
    { id: 'a', name: 'National day', kind: 'holiday', from: '2025-05-25', to: '2025-05-25', yearly: true },
    { id: 'b', name: 'Trip', kind: 'vacation', from: '2027-01-04', to: '2027-01-06', yearly: false },
  ];
  assert.deepEqual(holidayEntries(team, TODAY, mine).map((d) => d.name), ['Leap day', 'Office closed']);
});

test('using a link’s rules changes the rules from this week and keeps everything else', () => {
  const before = { ...TEAM, weekStart: 1, minutes: [0, 480, 480, 480, 480, 480, 0], festivals: { christmas: 1 }, vacationDays: 20, freeMinutes: 0 };
  const state = cleanState({
    ...newState(before, '2026-01-05'),
    days: { '2026-12-07': [{ in: 480, out: 960 }] },
    daysOff: [off('2026-08-03', '2026-08-07', 'vacation')],
  });
  const team = { ...TEAM, holidays: [{ name: 'Independence Day', everyYear: '05-25', days: 1 }] };
  assert.equal(usesRules(state, team, TODAY), false);

  applyRules(state, team, TODAY);
  assert.equal(state.weekStart, 0);
  assert.deepEqual(state.plans, [
    { from: '2026-01-05', minutes: before.minutes },
    { from: '2026-12-13', minutes: TEAM.minutes },
  ]);
  assert.deepEqual([state.vacationDays, state.freeMinutes, state.festivals], [10, 4 * H, TEAM.festivals]);
  assert.equal(allowanceOn(state, 'freeMinutes', '2026-11-30'), 0, 'earlier months keep the free hours they had');
  assert.equal(allowanceOn(state, 'vacationDays', '2025-12-31'), 20);
  assert.deepEqual(state.days, { '2026-12-07': [{ in: 480, out: 960 }] });
  assert.deepEqual(state.daysOff.map((d) => d.name), ['vacation 2026-08-03', 'Independence Day']);
  assert.equal(usesRules(state, team, TODAY), true);
  assert.doesNotThrow(() => cleanState(state));

  // Opening the same link again changes nothing.
  const again = structuredClone(state);
  applyRules(again, team, TODAY);
  assert.deepEqual(again, state);
});

test('a link with another week start leaves days already worked on their old plan', () => {
  // Sunday-start week, Friday off. The link starts weeks on Monday and works Monday to Friday.
  const state = cleanState(newState(TEAM, '2026-11-29'));
  const team = { ...TEAM, weekStart: 1, minutes: [0, 480, 480, 480, 480, 480, 0] };
  applyRules(state, team, TODAY);
  assert.equal(state.weekStart, 1);
  assert.deepEqual(state.plans.map((p) => p.from), ['2026-11-29', '2026-12-13']);
  assert.equal(planOn(state.plans, '2026-12-11'), 0);
  assert.equal(planOn(state.plans, '2026-12-18'), 480);
});

test('a link’s planned hours start today, and hours planned for later stay out of it', () => {
  const thursday = '2026-12-17';
  const later = { from: '2027-01-01', minutes: Array(7).fill(4 * H) };
  const state = cleanState(newState(TEAM, '2026-11-29'));
  state.plans.push(later);
  assert.equal(rulesOf(state, thursday).hoursPerDay.sunday, 10, 'the link has the hours in force now');
  assert.equal(usesRules(state, TEAM, thursday), true);
  applyRules(state, { ...TEAM, minutes: Array(7).fill(8 * H) }, thursday);
  assert.deepEqual(state.plans.map((p) => p.from), ['2026-11-29', thursday, '2027-01-01']);
  assert.equal(planOn(state.plans, '2026-12-13'), 10 * H, 'days already worked this week keep their plan');
});

test('a holiday from a link that is on right now still counts this year', () => {
  const team = { ...TEAM, holidays: [{ name: 'Office break', everyYear: '12-10', days: 7 }] };
  assert.deepEqual(holidayEntries(team, TODAY).map((d) => [d.from, d.to]), [['2026-12-10', '2026-12-16']]);
});

test('a new person set up from a link starts with valid data', () => {
  const sender = { ...newState(TEAM, TODAY), daysOff: [off('2026-05-25', '2026-05-25', 'holiday', { yearly: true })] };
  const { team } = rulesInLink(hashOf(sender));
  const state = cleanState({ ...newState(team, TODAY), daysOff: holidayEntries(team, TODAY) });
  assert.deepEqual([state.weekStart, state.plans[0].minutes, state.vacationDays, state.freeMinutes], [0, TEAM.minutes, 10, 4 * H]);
  assert.deepEqual(state.festivals, TEAM.festivals);
  assert.equal(state.daysOff.length, 1);
});
