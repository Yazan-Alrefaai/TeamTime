// Everything a person records, kept in this browser's storage and nowhere else.

import { fullYear, isDay, weekRange } from './dates.js';
import { FESTIVALS } from './daysoff.js';
import { DAY_MINUTES } from './hours.js';
import { MAX_FREE_HOURS, MAX_VACATION_DAYS } from './team.js';

// github.io sites of one account share storage, so the key carries the app's name.
export const KEY = 'teamtime:data';
const DAMAGED_KEY = 'teamtime:damaged';
const VERSION = 1;

export const KINDS = ['holiday', 'vacation', 'sick'];

export function newState(team, today) {
  return {
    version: VERSION,
    name: '',
    lang: null,
    weekStart: team.weekStart,
    startDate: today,
    begunOn: today, // The day the person began using TeamTime, whatever day they count from.
    plans: [{ from: weekRange(today, team.weekStart).from, minutes: [...team.minutes] }],
    days: {},
    active: null,
    marks: {},
    daysOff: [],
    festivals: { ...team.festivals },
    vacationDays: team.vacationDays ?? 0,
    freeMinutes: team.freeMinutes ?? 0,
    changes: {},
    lastBackup: null,
  };
}

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isText = (v, max) => typeof v === 'string' && v.length <= max;
const isSpan = (v) => isObject(v) && isDay(v.from) && isDay(v.to) && v.from <= v.to;
const mendDay = (v) => (typeof v === 'string' ? fullYear(v) : v);
const mendSpan = (v) => (isObject(v) ? { ...v, from: mendDay(v.from), to: mendDay(v.to) } : v);

/**
 * Check saved data or a backup field by field, and keep only what the app knows. Throws if it's unusable.
 * Two things are mended instead, because the first versions saved them and then couldn't read anything:
 * years typed with two digits, and a clock stopped after running for days. That one counts as a single day.
 */
export function cleanState(raw) {
  const check = (ok, field) => {
    if (!ok) throw new Error(`Unreadable ${field}`);
  };
  const entriesOf = (object, field, each) => {
    check(isObject(object), field);
    return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, each(key, value)]));
  };

  check(isObject(raw) && raw.version === VERSION, 'version');
  check(isText(raw.name, 80), 'name');
  check([null, 'en', 'ar'].includes(raw.lang), 'language');
  check(isInt(raw.weekStart, 0, 6), 'week start');
  const startDate = mendDay(raw.startDate);
  check(isDay(startDate), 'start date');
  // Added later too, so older data has none.
  const { begunOn } = raw;
  check(begunOn === undefined || isDay(begunOn), 'first day');
  check(raw.lastBackup === null || Number.isFinite(raw.lastBackup), 'backup date');
  check(Array.isArray(raw.plans) && raw.plans.length > 0, 'plan');
  check(Array.isArray(raw.daysOff), 'days off');

  // Added after the first release. Data saved before then has neither until fillNewRules adds them.
  const { vacationDays, freeMinutes } = raw;
  check(vacationDays === undefined || isInt(vacationDays, 0, MAX_VACATION_DAYS), 'vacation days');
  check(freeMinutes === undefined || isInt(freeMinutes, 0, MAX_FREE_HOURS * 60), 'free hours');

  // Also added later, and only there when it's needed. `marks` says what kind of day off each of them is.
  const { halfDays = [] } = raw;
  check(Array.isArray(halfDays) && halfDays.every(isDay), 'half days');
  const halves = halfDays.filter((day) => ['vacation', 'sick'].includes(raw.marks?.[day]));

  // What they were in earlier years and months, once one of them has changed.
  const { earlier } = raw;
  const earlierOf = (list, max) => {
    check(Array.isArray(list) && list.every((e) => isObject(e) && isDay(e.before) && isInt(e.value, 0, max)), 'earlier time off');
    return list.map((e) => ({ before: e.before, value: e.value })).sort((a, b) => (a.before < b.before ? -1 : 1));
  };
  check(earlier === undefined || isObject(earlier), 'earlier time off');

  const { active } = raw;
  check(active === null || (isObject(active) && isDay(active.day) && isInt(active.in, 0, DAY_MINUTES - 1)
    && Number.isFinite(active.since)), 'running clock');

  return {
    version: VERSION,
    name: raw.name,
    lang: raw.lang,
    weekStart: raw.weekStart,
    startDate,
    ...(begunOn && { begunOn }),
    plans: raw.plans.map((p) => {
      check(isObject(p) && isDay(p.from) && Array.isArray(p.minutes) && p.minutes.length === 7
        && p.minutes.every((m) => isInt(m, 0, DAY_MINUTES)), 'plan');
      return { from: p.from, minutes: [...p.minutes] };
    }).sort((a, b) => (a.from < b.from ? -1 : 1)),
    days: entriesOf(raw.days, 'hours', (day, list) => {
      check(isDay(day) && Array.isArray(list), 'hours');
      return list.map((e) => {
        check(isObject(e) && isInt(e.in, 0, DAY_MINUTES - 1) && isInt(e.out, e.in + 1, Infinity), 'hours');
        return { in: e.in, out: e.out > e.in + DAY_MINUTES * 2 ? e.in + DAY_MINUTES : e.out };
      });
    }),
    active: active && {
      day: active.day,
      in: active.in,
      since: active.since,
      ...(Number.isFinite(active.stillWorkingAt) && { stillWorkingAt: active.stillWorkingAt }),
    },
    marks: entriesOf(raw.marks, 'day marks', (day, kind) => {
      check(isDay(day) && ['work', ...KINDS].includes(kind), 'day marks');
      return kind;
    }),
    ...(halves.length > 0 && { halfDays: halves }),
    daysOff: raw.daysOff.map(mendSpan).map((d) => {
      check(isSpan(d) && isText(d.id, 60) && isText(d.name, 80) && KINDS.includes(d.kind), 'days off');
      return { id: d.id, name: d.name, kind: d.kind, from: d.from, to: d.to, yearly: d.yearly === true };
    }),
    festivals: Object.fromEntries(Object.entries(entriesOf(raw.festivals, 'festivals', (_, days) => {
      check(isInt(days, 1, 30), 'festivals');
      return days;
    })).filter(([id]) => FESTIVALS.some((f) => f.id === id))),
    ...(vacationDays === undefined ? {} : { vacationDays }),
    ...(freeMinutes === undefined ? {} : { freeMinutes }),
    ...(earlier && {
      earlier: {
        ...(earlier.vacationDays && { vacationDays: earlierOf(earlier.vacationDays, MAX_VACATION_DAYS) }),
        ...(earlier.freeMinutes && { freeMinutes: earlierOf(earlier.freeMinutes, MAX_FREE_HOURS * 60) }),
      },
    }),
    changes: entriesOf(raw.changes, 'holiday changes', (_, value) => {
      const change = mendSpan(value);
      check(change === null || isSpan(change), 'holiday changes');
      return change && { from: change.from, to: change.to };
    }),
    lastBackup: raw.lastBackup,
  };
}

export const toBackup = (state, savedAt) => JSON.stringify({ app: 'TeamTime', savedAt, data: state }, null, 2);

/**
 * Vacation days and free hours came after the first release. Data saved before then starts them from the
 * team's values, like someone setting up now. A 0 is kept, because the person chose it.
 */
export function fillNewRules(state, team) {
  state.vacationDays ??= team.vacationDays;
  state.freeMinutes ??= team.freeMinutes;
}

/** The state inside a backup file. Throws if the file isn't one. */
export function fromBackup(text) {
  const file = JSON.parse(text);
  if (file?.app !== 'TeamTime') throw new Error('Not a TeamTime backup');
  return cleanState(file.data);
}

/**
 * Holds the state and saves every change straight away. `storage` is localStorage in the app.
 * Each change is applied to what is saved now, so two open windows can't undo each other's work.
 */
export function createStore(storage) {
  const listeners = new Set();
  let state = null;
  let damaged = false;

  const read = () => {
    const text = storage.getItem(KEY);
    damaged = false;
    if (text === null) return null;
    try {
      return cleanState(JSON.parse(text));
    } catch {
      damaged = true;
      try {
        storage.setItem(DAMAGED_KEY, text);
      } catch {
        // A full storage has no room for a copy, but the person still has to hear about it.
      }
      return null;
    }
  };
  const tell = () => listeners.forEach((listener) => listener(state));
  const save = (next) => {
    storage.setItem(KEY, JSON.stringify(next));
    state = next;
    damaged = false;
    tell();
  };

  return {
    get state() { return state; },
    /**
     * True when the saved data couldn't be read, until something readable is saved or everything is erased. A copy is
     * kept under another key if there is room.
     */
    get damaged() { return damaged; },
    open() {
      state = read();
      return state;
    },
    replace(next) { save(cleanState(next)); },
    /** Throws without saving if the result couldn't be read again, so one bad value can't cost all the hours. */
    update(change) {
      const next = structuredClone(read() ?? state);
      change(next);
      save(cleanState(next));
    },
    erase() {
      storage.removeItem(KEY);
      storage.removeItem(DAMAGED_KEY);
      state = null;
      damaged = false;
      tell();
    },
    /** Pick up a change made in another window. Returns false if it wasn't to this data. */
    reload(key) {
      if (key !== null && key !== KEY) return false;
      state = read();
      tell();
      return true;
    },
    subscribe(listener) { listeners.add(listener); },
  };
}
