import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore, fromBackup, newState, toBackup } from '../app/js/store.js';

const TEAM = { weekStart: 0, minutes: [600, 420, 360, 360, 360, 0, 300], festivals: { christmas: 1 }, holidays: [] };

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

const used = () => ({
  ...newState(TEAM, '2026-12-06'),
  name: 'Lina',
  days: { '2026-12-06': [{ in: 480, out: 1080 }] },
  active: { day: '2026-12-07', in: 540, since: 1_796_600_000_000 },
  marks: { '2026-12-08': 'sick' },
  daysOff: [{ id: 'x', name: 'Trip', kind: 'vacation', from: '2026-12-20', to: '2026-12-22', yearly: false }],
  changes: { 'christmas@2026': null },
});

test('a running clock is still running after the app closes', () => {
  const storage = fakeStorage();
  const first = createStore(storage);
  first.replace(used());
  const second = createStore(storage);
  assert.deepEqual(second.open(), used());
});

test('a change in one window does not undo a change in another', () => {
  const storage = fakeStorage();
  const a = createStore(storage);
  const b = createStore(storage);
  a.replace(newState(TEAM, '2026-12-06'));
  b.open();
  a.update((s) => { s.days['2026-12-06'] = [{ in: 480, out: 600 }]; });
  b.update((s) => { s.name = 'Lina'; });
  assert.deepEqual(createStore(storage).open().days, { '2026-12-06': [{ in: 480, out: 600 }] });
  assert.equal(b.state.name, 'Lina');
});

test('if saving fails, the app does not pretend it worked', () => {
  const storage = fakeStorage();
  const store = createStore(storage);
  store.replace(newState(TEAM, '2026-12-06'));
  storage.setItem = () => { throw new Error('full'); };
  assert.throws(() => store.update((s) => { s.name = 'Lina'; }));
  assert.equal(store.state.name, '');
});

test('nothing is saved that could not be read again', () => {
  const storage = fakeStorage();
  const store = createStore(storage);
  store.replace(used());
  const before = storage.data.get('teamtime:data');
  assert.throws(() => store.update((s) => { s.startDate = '20266-12-01'; }));
  assert.throws(() => store.update((s) => { s.days['2026-12-06'] = [{ in: 480, out: 480 }]; }));
  assert.equal(storage.data.get('teamtime:data'), before);
  assert.deepEqual(store.state, used());
});

test('hours the first versions saved but could not read come back', () => {
  const saved = used();
  // A clock stopped after four days, and years typed as "26".
  saved.days['2026-12-07'] = [{ in: 540, out: 540 + 5809 }];
  saved.startDate = '0026-12-06';
  saved.daysOff[0] = { ...saved.daysOff[0], from: '0026-12-20', to: '0026-12-22' };
  saved.changes['new-year@2027'] = { from: '0027-01-02', to: '0027-01-02' };
  const store = createStore(fakeStorage({ 'teamtime:data': JSON.stringify(saved) }));
  const state = store.open();
  assert.equal(store.damaged, false);
  assert.deepEqual(state.days, { '2026-12-06': [{ in: 480, out: 1080 }], '2026-12-07': [{ in: 540, out: 540 + 1440 }] });
  assert.equal(state.startDate, '2026-12-06');
  assert.deepEqual(state.daysOff, used().daysOff);
  assert.deepEqual(state.changes['new-year@2027'], { from: '2027-01-02', to: '2027-01-02' });
});

test('half days are kept while their day is a vacation or a sick day', () => {
  const saved = { ...used(), marks: { '2026-12-08': 'sick', '2026-12-09': 'work' }, halfDays: ['2026-12-08', '2026-12-09', '2026-12-10'] };
  const restored = fromBackup(toBackup(saved, '2026-12-10T10:00:00Z'));
  assert.deepEqual(restored.halfDays, ['2026-12-08']);
  assert.equal('halfDays' in fromBackup(toBackup(used(), '2026-12-10T10:00:00Z')), false, 'saved before there were half days');
  assert.throws(() => fromBackup(toBackup({ ...used(), halfDays: ['tomorrow'] })), /half days/);
});

test('the day someone began using TeamTime stays, and data from before it was kept has none', () => {
  const { begunOn, ...older } = used();
  assert.equal(begunOn, '2026-12-06');
  assert.equal(fromBackup(toBackup({ ...used(), startDate: '2026-11-01' }, '2026-12-10T10:00:00Z')).begunOn, '2026-12-06');
  const store = createStore(fakeStorage({ 'teamtime:data': JSON.stringify(older) }));
  assert.deepEqual(store.open(), older);
  assert.throws(() => fromBackup(toBackup({ ...used(), begunOn: 'today' })), /first day/);
});

test('damaged data is set aside, not deleted', () => {
  const storage = fakeStorage({ 'teamtime:data': '{"version":1,' });
  const store = createStore(storage);
  assert.equal(store.open(), null);
  assert.equal(store.damaged, true);
  assert.equal(storage.data.get('teamtime:damaged'), '{"version":1,');
});

test('damaged data is still reported when there is no room for a copy', () => {
  const storage = fakeStorage({ 'teamtime:data': '{"version":1,' });
  storage.setItem = () => { throw new Error('full'); };
  const store = createStore(storage);
  assert.equal(store.open(), null);
  assert.equal(store.damaged, true);
  assert.equal(storage.data.get('teamtime:data'), '{"version":1,');
});

test('data stops being called damaged once something else is saved, or everything is erased', () => {
  const broken = { 'teamtime:data': '{"version":1,"name":' };
  const begun = createStore(fakeStorage(broken));
  begun.open();
  assert.equal(begun.damaged, true);
  begun.replace(newState(TEAM, '2026-12-06'));
  assert.equal(begun.damaged, false, 'a fresh start, or a restored backup');
  begun.erase();
  assert.equal(begun.damaged, false, 'erased after that');

  const erased = createStore(fakeStorage(broken));
  erased.open();
  erased.erase();
  assert.equal(erased.damaged, false, 'erased straight away');

  const storage = fakeStorage(broken);
  const other = createStore(storage);
  other.open();
  storage.removeItem('teamtime:data');
  other.reload('teamtime:data');
  assert.equal(other.damaged, false, 'erased in another window');
});

test('a backup brings everything back', () => {
  assert.deepEqual(fromBackup(toBackup(used(), '2026-12-10T10:00:00Z')), used());
});

test('files that are not a good backup are refused', () => {
  const broken = (change) => {
    const state = used();
    change(state);
    return toBackup(state);
  };
  assert.throws(() => fromBackup('hello'));
  assert.throws(() => fromBackup('{"app":"Other"}'));
  assert.throws(() => fromBackup(broken((s) => { s.days['2026-12-06'][0].out = 10; })));
  assert.throws(() => fromBackup(broken((s) => { s.days['2026-13-06'] = []; })));
  assert.throws(() => fromBackup(broken((s) => { s.plans = []; })));
  assert.throws(() => fromBackup(broken((s) => { s.version = 2; })));
});
