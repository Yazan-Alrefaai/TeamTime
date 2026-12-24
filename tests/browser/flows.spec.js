// What people do in TeamTime, from the first visit to a backup, done in a real browser.
// The tests look at what was saved and at the controls' ids, so a new look doesn't break them.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { person, teamTime, TODAY } from './teamtime.js';

const tt = teamTime();
const TUESDAY = '2026-12-15';
const startOf = (n) => `dialog .entry:nth-child(${n}) input:first-of-type`;
const endOf = (n) => `dialog .entry:nth-child(${n}) input:last-of-type`;
const problems = () => tt.run(() => [...document.querySelectorAll('dialog .error')].map((p) => p.textContent).filter(Boolean));
const undo = () => tt.click('#toast button');

describe('starting out', () => {
  test('a new person sets up their week, and it is still there after a reload', async () => {
    await tt.open();
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'setup');
    await tt.fill('#plan-0', 480);
    await tt.fill('#vacation-days', 12);
    await tt.fill('#free-hours', 0);
    await tt.click('#festival-christmas');
    await tt.fill('#name', '  Lina ');
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');

    const saved = await tt.saved();
    assert.equal(saved.name, 'Lina');
    assert.equal(saved.startDate, TODAY);
    assert.deepEqual(saved.plans, [{ from: '2026-12-13', minutes: [480, 420, 360, 360, 360, 0, 300] }]);
    assert.equal(saved.vacationDays, 12);
    assert.equal(saved.freeMinutes, 0);
    assert.equal(saved.festivals.christmas, undefined);
    assert.equal(saved.festivals['eid-al-fitr'], 3);

    await tt.reload();
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'week');
    assert.deepEqual(await tt.saved(), saved);
  });

  test('setup can be done in Arabic', async () => {
    await tt.open();
    await tt.click('#lang-ar');
    await tt.until(() => document.documentElement.dir === 'rtl');
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    assert.equal((await tt.saved()).lang, 'ar');
    assert.equal(await tt.text('#switch'), 'ابدأ الدوام');
  });

  test('hours that can’t be read are kept, and the setup page says so', async () => {
    await tt.open({ storage: { 'teamtime:data': '{"version":1,"name":' } });
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'setup');
    assert.ok(await tt.has('.setup .notice'));
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:data')), '{"version":1,"name":');
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:damaged')), '{"version":1,"name":');
  });
});

describe('the clock', () => {
  test('start, stop and undo', async () => {
    await tt.open({ state: person(), time: '9:00' });
    await tt.click('#switch');
    assert.equal((await tt.saved()).active.in, 540);
    assert.equal(await tt.run(() => document.querySelector('.clock').dataset.on), 'true');

    await tt.pass(95);
    assert.equal(await tt.run(() => document.querySelector('.timer').textContent.slice(0, 4)), '1:35');
    await tt.click('#switch');
    let saved = await tt.saved();
    assert.equal(saved.active, null);
    assert.deepEqual(saved.days[TODAY], [{ in: 540, out: 635 }]);

    await undo();
    saved = await tt.saved();
    assert.equal(saved.active.in, 540, 'the clock runs again');
    assert.equal(saved.days[TODAY], undefined);
  });

  test('the clock keeps counting while TeamTime is closed', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }), time: '12:30' });
    assert.equal(await tt.run(() => document.querySelector('.timer').textContent.slice(0, 4)), '3:30');
  });

  test('a double click starts the clock once', async () => {
    await tt.open({ state: person() });
    await tt.click('#switch', { times: 2 });
    assert.equal((await tt.saved()).active.in, 600);
  });

  test('a second click, on a computer too busy to show the first one, does not stop the clock', async () => {
    await tt.open({ state: person() });
    await tt.run(() => {
      const { setItem } = Storage.prototype;
      const busy = () => { for (const end = performance.now() + 1000; performance.now() < end;); };
      Storage.prototype.setItem = function slow(...args) {
        Storage.prototype.setItem = setItem;
        // Both while the start is saved, and then before the page hears of the second click.
        busy();
        queueMicrotask(busy);
        setItem.apply(this, args);
      };
    });
    await tt.click('#switch', { times: 2 });
    assert.equal((await tt.saved()).active?.in, 600);
  });

  test('a click still counts in a browser that gives it no time', async () => {
    await tt.open({ state: person() });
    const click = () => tt.run(() => {
      const event = new MouseEvent('click', { bubbles: true });
      Object.defineProperty(event, 'timeStamp', { value: 0 });
      document.getElementById('switch').dispatchEvent(event);
    });
    await click();
    assert.equal((await tt.saved()).active.in, 600);
    await new Promise((done) => { setTimeout(done, 800); });
    await click();
    assert.equal((await tt.saved()).active, null);
  });

  test('stopping within a minute adds nothing', async () => {
    await tt.open({ state: person() });
    await tt.click('#switch');
    await new Promise((done) => { setTimeout(done, 800); });
    await tt.click('#switch');
    const saved = await tt.saved();
    assert.equal(saved.active, null);
    assert.equal(saved.days[TODAY], undefined);
  });

  test('work past midnight belongs to the day it started', async () => {
    await tt.open({ state: person(), time: '21:00' });
    await tt.click('#switch');
    await tt.pass(5 * 60);
    await tt.click('#switch');
    assert.deepEqual((await tt.saved()).days[TODAY], [{ in: 1260, out: 1560 }]);
  });
});

describe('the dot on the app’s icon', () => {
  const dots = () => tt.run(() => globalThis.test.dots.splice(0));
  for (const tab of ['week', 'settings']) {
    test(`follows the clock: ${tab}`, async () => {
      await tt.open({ state: person(), tab });
      await tt.run(() => {
        const { test: page } = globalThis;
        page.dots = [];
        navigator.setAppBadge = async () => { page.dots.push('on'); };
        navigator.clearAppBadge = async () => { page.dots.push('off'); };
      });
      await tt.click('#switch');
      await tt.until(() => globalThis.test.dots.length);
      assert.equal((await dots()).at(-1), 'on');
      await tt.pass(30);
      await dots();
      await tt.click('#switch');
      await tt.until(() => globalThis.test.dots.length);
      assert.equal((await dots()).at(-1), 'off');
    });
  }
});

describe('forgetting to start or stop', () => {
  const running = (day, minute) => person({ active: { day, in: minute }, days: {} });

  test('after 13 hours TeamTime asks, and someone who is still working goes on', async () => {
    await tt.open({ state: running(TODAY, 540), time: '22:05' });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.click('dialog footer button[type=button]');
    await tt.noDialog();
    assert.ok((await tt.saved()).active.stillWorkingAt);
    await tt.click('#switch');
    assert.deepEqual((await tt.saved()).days[TODAY], [{ in: 540, out: 1325 }]);
  });

  test('after four days Stop work is still in view, always asks, and nothing is lost', async () => {
    await tt.open({ state: running('2026-12-13', 540) });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.browser.press('Escape');
    await tt.noDialog();
    const button = await tt.run(() => document.getElementById('switch').getBoundingClientRect().bottom);
    assert.ok(button < 900, `Stop work ends at ${button}px in a window 900px high`);

    await tt.click('#switch');
    await tt.fill('#left-at', '14:30');
    await tt.submit();
    await tt.noDialog();
    await tt.reload();
    const saved = await tt.saved();
    assert.deepEqual(saved.days, { '2026-12-13': [{ in: 540, out: 870 }] });
    assert.equal(saved.active, null);
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:damaged')), null);
  });

  test('someone who forgot to start moves the start back', async () => {
    await tt.open({ state: person(), time: '10:15' });
    await tt.click('#switch');
    await tt.click('#fix-day');
    await tt.fill(startOf(1), '09:00');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).active.in, 540);
    assert.equal(await tt.run(() => document.querySelector('.timer').textContent.slice(0, 4)), '1:15');
  });

  test('someone who forgot to stop enters when they left', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }), time: '19:00' });
    await tt.click('#fix-day');
    await tt.fill('#active-end', '17:30');
    await tt.submit();
    await tt.noDialog();
    const saved = await tt.saved();
    assert.equal(saved.active, null);
    assert.deepEqual(saved.days[TODAY], [{ in: 540, out: 1050 }]);
  });

  test('a clock started by mistake can be thrown away, and undone', async () => {
    const lunch = { in: 420, out: 480 };
    await tt.open({ state: person({ active: { day: TODAY, in: 540 }, days: { [TODAY]: [lunch] } }), time: '9:20' });
    const { active } = await tt.saved();
    await tt.click('#fix-day');
    await tt.click('#remove-active');
    assert.equal(await tt.has('#active-end'), false);
    assert.equal(await tt.text('dialog .entries .note'), 'The clock stops when you save, and its time isn’t added.');
    // Hours in its place are fine now.
    await tt.click('#add-hours');
    await tt.fill(startOf(2), '08:30');
    await tt.fill(endOf(2), '09:10');
    await tt.submit();
    await tt.noDialog();
    let saved = await tt.saved();
    assert.equal(saved.active, null);
    assert.deepEqual(saved.days[TODAY], [lunch, { in: 510, out: 550 }]);
    await undo();
    saved = await tt.saved();
    assert.deepEqual(saved.active, active);
    assert.deepEqual(saved.days[TODAY], [lunch]);
  });

  test('saving when you left can be undone, and can start today’s clock too', async () => {
    const forgot = () => tt.open({ state: running('2026-12-16', 540), time: '08:30' });
    const hours = { '2026-12-16': [{ in: 540, out: 1020 }] };
    await forgot();
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.fill('#left-at', '17:00');
    await tt.submit();
    await tt.noDialog();
    let saved = await tt.saved();
    assert.deepEqual([saved.active, saved.days], [null, hours]);
    await undo();
    saved = await tt.saved();
    assert.deepEqual([saved.active.day, saved.active.in, saved.days], ['2026-12-16', 540, {}]);

    await forgot();
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.fill('#left-at', '17:00');
    await tt.click('#start-now');
    await tt.pass(5);
    await tt.submit();
    await tt.noDialog();
    saved = await tt.saved();
    assert.deepEqual([saved.active.day, saved.active.in, saved.days], [TODAY, 515, hours]);
    assert.match(await tt.text('#toast span'), /^Stopped\. 8h added to Wednesday.* Started at 8:35\sAM\.$/);
    // One Undo takes back both.
    await undo();
    saved = await tt.saved();
    assert.deepEqual([saved.active.day, saved.active.in, saved.days], ['2026-12-16', 540, {}]);
  });

  // TeamTime was left open, so it asked in the evening, and the person answers the next morning.
  test('today’s clock is offered once the day after has come, also in a dialog that was already there', async () => {
    await tt.open({ state: running(TODAY, 540), time: '22:05' });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    assert.equal(await tt.run(() => document.getElementById('start-now').checkVisibility()), false);
    await tt.pass(625);
    await tt.until(() => document.getElementById('start-now').checkVisibility());
    await tt.fill('#left-at', '17:00');
    await tt.click('#start-now');
    await tt.submit();
    await tt.noDialog();
    const { active, days } = await tt.saved();
    assert.deepEqual([active.day, active.in, days], ['2026-12-18', 510, { [TODAY]: [{ in: 540, out: 1020 }] }]);
  });

  test('the time someone left can be after TeamTime asked', async () => {
    await tt.open({ state: running(TODAY, 300), time: '18:05' });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.pass(30);
    await tt.fill('#left-at', '18:20');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days[TODAY], [{ in: 300, out: 1100 }]);
  });
});

describe('correcting a day', () => {
  test('a day nobody recorded can be filled in, with a break', async () => {
    const state = person();
    delete state.days[TUESDAY];
    await tt.open({ state });
    await tt.click(`#day-${TUESDAY}`);
    await tt.fill(startOf(1), '08:30');
    await tt.fill(endOf(1), '12:00');
    await tt.click('#add-hours');
    await tt.fill(startOf(2), '13:00');
    await tt.fill(endOf(2), '17:00');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days[TUESDAY], [{ in: 510, out: 720 }, { in: 780, out: 1020 }]);
  });

  test('mistakes are explained beside the time, and nothing is saved', async () => {
    await tt.open({ state: person({ days: { [TODAY]: [{ in: 480, out: 540 }] } }), time: '10:00' });
    await tt.click(`#day-${TODAY}`);
    await tt.click('#add-hours');
    for (const [start, end, message] of [
      ['09:30', '', 'Fill in both times.'],
      ['09:30', '09:30', 'Start and end are the same.'],
      ['09:30', '11:00', 'That’s later than now.'],
      ['08:30', '09:30', 'This overlaps other hours.'],
    ]) {
      await tt.fill(startOf(2), start);
      await tt.fill(endOf(2), end);
      await tt.submit();
      const found = await problems();
      assert.ok(found.includes(message), `${start}–${end}: ${JSON.stringify(found)}`);
    }
    assert.deepEqual((await tt.saved()).days[TODAY], [{ in: 480, out: 540 }]);
  });

  // Someone opens the dialog, is called away, and comes back to it.
  test('a time that has come since the dialog was opened can be saved', async () => {
    await tt.open({ state: person(), time: '10:00' });
    await tt.click('#fix-day');
    await tt.pass(20);
    await tt.fill(startOf(1), '09:00');
    await tt.fill(endOf(1), '10:15');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days[TODAY], [{ in: 540, out: 615 }]);

    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }), time: '10:00' });
    await tt.click('#fix-day');
    await tt.pass(20);
    await tt.fill(startOf(1), '10:10');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).active.in, 610);
  });

  test('after a mistake, the focus is in the box to change', async () => {
    const focused = () => tt.run(() => [...document.querySelectorAll('dialog .entry input')].indexOf(document.activeElement));
    await tt.open({ state: person({ days: { [TODAY]: [{ in: 480, out: 540 }] } }), time: '10:00' });
    await tt.click(`#day-${TODAY}`);
    await tt.click('#add-hours');
    // The third box is the new start, and the fourth the new end.
    for (const [start, end, box] of [['09:30', '11:00', 3], ['11:00', '11:30', 2], ['09:30', '', 3], ['', '09:30', 2], ['09:30', '09:30', 3], ['08:30', '09:30', 2]]) {
      await tt.fill(startOf(2), start);
      await tt.fill(endOf(2), end);
      await tt.submit();
      assert.equal(await focused(), box, `${start}–${end}`);
    }

    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }), time: '10:00' });
    await tt.click('#fix-day');
    for (const [start, end, box] of [['11:00', '', 0], ['', '', 0], ['09:00', '10:30', 1]]) {
      await tt.fill(startOf(1), start);
      await tt.fill(endOf(1), end);
      await tt.submit();
      assert.equal(await focused(), box, `running, ${start}–${end}`);
    }

    // The clock's start, the third box, is moved into hours that were there already.
    await tt.open({ state: person({ active: { day: TODAY, in: 570 }, days: { [TODAY]: [{ in: 480, out: 540 }] } }), time: '10:00' });
    await tt.click('#fix-day');
    await tt.fill(startOf(2), '08:30');
    await tt.submit();
    assert.equal(await focused(), 2, 'running, into other hours');
  });

  test('an end that makes a day very long is asked about, and saved the second time', async () => {
    await tt.open({ state: person() });
    await tt.click('#day-2026-12-14');
    await tt.fill(endOf(1), '05:00');
    await tt.submit();
    assert.deepEqual(await problems(), ['That’s 20h. Correct it, or press Save again if it’s right.']);
    assert.deepEqual((await tt.saved()).days['2026-12-14'], [{ in: 540, out: 1080 }]);
    // Other times are asked about again.
    await tt.fill(endOf(1), '06:00');
    await tt.submit();
    assert.match((await problems())[0], /^That’s 21h/);
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days['2026-12-14'], [{ in: 540, out: 1800 }]);
    // Hours that were already there are not asked about.
    await tt.click('#day-2026-12-14');
    await tt.click('#day-kind-sick');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).marks['2026-12-14'], 'sick');
  });

  test('an end before the start of the running clock is called that', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }), time: '10:00' });
    await tt.click('#fix-day');
    await tt.fill('#active-end', '08:30');
    assert.equal(await tt.text('dialog .entry-now'), '23h 30m, next day');
    await tt.submit();
    assert.deepEqual(await problems(), ['The end is before the start.']);
  });

  test('hours on a day after the clock was started say that the clock is still running', async () => {
    await tt.open({ state: person({ active: { day: '2026-12-16', in: 1260 }, days: {} }), time: '07:00' });
    await tt.click(`#day-${TODAY}`);
    await tt.fill(startOf(1), '05:00');
    await tt.fill(endOf(1), '06:00');
    await tt.submit();
    const [found] = await problems();
    assert.match(found, /^The clock has been running since Wednesday.* 9:00\sPM\. Press Stop work first\.$/);
  });

  test('removing a day’s hours leaves the day empty', async () => {
    await tt.open({ state: person() });
    await tt.click('#day-2026-12-13');
    await tt.click('dialog .entry .arrow');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).days['2026-12-13'], undefined);
  });

  test('marking a day as vacation uses one of the year’s days', async () => {
    const state = person();
    delete state.days[TUESDAY];
    await tt.open({ state });
    await tt.click(`#day-${TUESDAY}`);
    await tt.click('#day-kind-vacation');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).marks, { [TUESDAY]: 'vacation' });
    await tt.toTab('daysOff');
    assert.match(await tt.text('.allowance'), /\b9\b/, 'nine of ten days are left');
  });

  test('half a day of vacation takes half the plan and half a vacation day', async () => {
    const state = person({ marks: { [TUESDAY]: 'sick' } });
    state.days[TUESDAY] = [{ in: 540, out: 780 }];
    await tt.open({ state });
    const before = await tt.saved();
    await tt.click(`#day-${TUESDAY}`);
    await tt.click('#day-kind-work');
    assert.equal(await tt.run(() => document.getElementById('half-day').checkVisibility()), false);
    await tt.click('#day-kind-vacation');
    await tt.click('#half-day');
    await tt.submit();
    await tt.noDialog();
    let saved = await tt.saved();
    assert.deepEqual([saved.marks, saved.halfDays], [{ [TUESDAY]: 'vacation' }, [TUESDAY]]);
    assert.match(await tt.text(`#day-${TUESDAY}`), /Half-day vacation 4h of 4h$/);
    // The building has its half of the floors.
    assert.ok(await tt.has(`#lot-${TUESDAY} .tower`));
    await tt.toTab('daysOff');
    assert.match(await tt.text('.allowance'), /9\.5 of 10 days 0\.5 taken, 0 coming up/);
    assert.deepEqual(await tt.run(() => [...document.querySelectorAll('.allowance-days span')].slice(-2).map((el) => el.dataset.day)), ['left', 'taken']);
    await undo();
    assert.deepEqual(await tt.saved(), before);

    // It is still half when the day is opened again, and a normal day has no half.
    await tt.open({ state: saved });
    await tt.click(`#day-${TUESDAY}`);
    assert.equal(await tt.run(() => document.getElementById('half-day').checked), true);
    await tt.click('#day-kind-work');
    await tt.submit();
    await tt.noDialog();
    saved = await tt.saved();
    assert.deepEqual([saved.marks, saved.halfDays], [{}, undefined]);
  });

  test('one day of a vacation can be only half', async () => {
    const trip = { id: 'a', name: 'Trip', kind: 'vacation', from: '2026-12-20', to: '2026-12-22', yearly: false };
    await tt.open({ state: person({ daysOff: [trip] }), tab: 'month' });
    await tt.click('#cell-2026-12-21');
    await tt.click('#half-day');
    await tt.submit();
    await tt.noDialog();
    const saved = await tt.saved();
    assert.deepEqual([saved.marks, saved.halfDays], [{ '2026-12-21': 'vacation' }, ['2026-12-21']]);
    await tt.toTab('daysOff');
    assert.match(await tt.text('.allowance'), /7\.5 of 10 days/);
  });

  test('after half a day off, a forgotten clock suggests the end of the other half', async () => {
    const wednesday = '2026-12-16';
    await tt.open({ state: person({ active: { day: wednesday, in: 540 }, days: {}, marks: { [wednesday]: 'sick' }, halfDays: [wednesday] }) });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    assert.equal(await tt.run(() => document.getElementById('left-at').value), '13:00');
  });

  test('Escape closes the dialog, changes nothing and goes back to the same row', async () => {
    const state = person();
    await tt.open({ state });
    await tt.click('#day-2026-12-14');
    await tt.fill(startOf(1), '07:00');
    await tt.browser.press('Escape');
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days, state.days);
    assert.equal(await tt.run(() => document.activeElement.id), 'day-2026-12-14');
  });
});

describe('help with a day', () => {
  test('an empty workday takes the usual hours with one click, as long as that day’s plan', async () => {
    for (const [empty, end, minutes] of [['2026-12-14', '17:35', 1055], [TUESDAY, '17:05', 1025]]) {
      const state = person();
      for (const day of ['2026-12-09', '2026-12-10', '2026-12-13']) state.days[day] = [{ in: 545, out: 1000 }];
      delete state.days[empty];
      await tt.open({ state });
      await tt.click(`#day-${empty}`);
      await tt.click('#use-usual');
      assert.deepEqual(await tt.run(() => [...document.querySelectorAll('dialog .entry input')].map((e) => e.value)), ['09:05', end]);
      assert.equal(await tt.has('#use-usual'), false);
      await tt.submit();
      await tt.noDialog();
      assert.deepEqual((await tt.saved()).days[empty], [{ in: 545, out: minutes }]);
    }
  });

  test('usual hours are only offered where they make sense', async () => {
    const state = person({ marks: { '2026-12-14': 'sick' } });
    for (const day of ['2026-12-08', '2026-12-09', '2026-12-10']) state.days[day] = [{ in: 545, out: 1000 }];
    delete state.days['2026-12-14'];
    await tt.open({ state });
    // Hours are there already, a sick day, today before the day is over, a day without work, and tomorrow.
    for (const day of [TUESDAY, '2026-12-14', TODAY, '2026-12-18', '2026-12-19']) {
      await tt.click(`#day-${day}`);
      assert.equal(await tt.has('#use-usual'), false, day);
      await tt.browser.press('Escape');
      await tt.noDialog();
    }
  });

  test('several times on one day are added up', async () => {
    await tt.open({ state: person({ days: { [TUESDAY]: [{ in: 540, out: 720 }, { in: 750, out: 1020 }] } }) });
    await tt.click(`#day-${TUESDAY}`);
    assert.equal(await tt.text('dialog .entries-sum'), '7h 30m in total');
    await tt.fill(endOf(2), '17:30');
    assert.equal(await tt.text('dialog .entries-sum'), '8h in total');
    await tt.click('dialog .entry:nth-child(2) .arrow');
    assert.equal(await tt.text('dialog .entries-sum'), '');
  });
});

describe('people who double-click everything', () => {
  const TWICE = { times: 2 };
  const inDialog = () => tt.run(() => {
    const dialog = document.querySelector('dialog[open]');
    return dialog && [dialog.querySelector('h2').textContent, ...[...dialog.querySelectorAll('input')].map((i) => (i.type === 'radio' ? i.checked : i.value))];
  });

  // On each of these, something else of the dialog comes up under the mouse: a bin, a kind of day, a button.
  for (const [tab, width, height] of [['week', 1366, 657], ['week', 1280, 585], ['month', 1366, 657], ['month', 1440, 900]]) {
    test(`opening a day changes nothing in it: ${tab}, ${width} by ${height}`, async () => {
      for (const day of [TUESDAY, '2026-12-16']) {
        const place = `#${tab === 'week' ? 'day' : 'cell'}-${day}`;
        const opened = async (options) => {
          await tt.open({ state: person(), tab, size: [width, height] });
          await tt.click(place, options);
          return inDialog();
        };
        assert.deepEqual(await opened(TWICE), await opened());
      }
    });
  }

  test('saving does not reach what is behind the button', async () => {
    await tt.open({ state: person(), tab: 'month' });
    await tt.click(`#cell-${TUESDAY}`);
    await tt.click('dialog button[type=submit]', TWICE);
    assert.equal(await inDialog(), null);

    // On a phone, the tabs are there.
    await tt.open({ state: person(), size: [375, 812], phone: true });
    await tt.click(`#day-${TUESDAY}`);
    await tt.click('dialog button[type=submit]', TWICE);
    assert.equal(await inDialog(), null);
    assert.equal(await tt.run(() => location.hash), '#week');
  });

  test('removing an entry leaves the next one, which moves up to its place', async () => {
    // So many that the dialog is as high as the window, and stays where it is.
    const entries = Array.from({ length: 6 }, (_, i) => ({ in: 480 + i * 60, out: 510 + i * 60 }));
    await tt.open({ state: person({ days: { [TUESDAY]: entries } }), size: [1280, 585] });
    await tt.click(`#day-${TUESDAY}`);
    await tt.click('dialog .entry:nth-child(1) button', TWICE);
    assert.equal(await tt.run(() => document.querySelectorAll('dialog .entry').length), 5);
  });

  test('the arrows still count every click', async () => {
    await tt.open({ state: person() });
    await tt.click('#step-back', { times: 3 });
    assert.equal(await tt.text('#view-title'), 'November 22 – 28');
  });

  test('a later click in the same place counts', async () => {
    await tt.open({ state: person(), size: [1366, 657] });
    await tt.click(`#day-${TUESDAY}`);
    // This bin has come up right under the mouse.
    await tt.click('dialog .entry:nth-child(2) button');
    assert.equal(await tt.run(() => document.querySelectorAll('dialog .entry').length), 1);
  });

  test('a label ticks its box in Firefox too, which sends the box a whole click of its own', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => {
      const box = document.getElementById('festival-christmas');
      const [label] = box.labels;
      const { left, top } = label.getBoundingClientRect();
      const click = () => new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: left + 5, clientY: top + 5 });
      label.addEventListener('click', (e) => {
        if (e.target !== label) return;
        e.preventDefault();
        box.dispatchEvent(click());
      });
      label.dispatchEvent(click());
    });
    assert.equal((await tt.saved()).festivals.christmas, undefined);
  });
});

describe('undo', () => {
  test('a corrected day', async () => {
    await tt.open({ state: person() });
    const before = await tt.saved();
    await tt.click(`#day-${TUESDAY}`);
    await tt.fill(endOf(1), '12:00');
    await tt.submit();
    await tt.noDialog();
    assert.notDeepEqual(await tt.saved(), before);
    await undo();
    assert.deepEqual(await tt.saved(), before);
  });

  test('a removed day off and a skipped holiday', async () => {
    const trip = { id: 'a', name: 'Trip', kind: 'vacation', from: '2026-12-20', to: '2026-12-22', yearly: false };
    await tt.open({ state: person({ daysOff: [trip] }), tab: 'daysOff' });
    const before = await tt.saved();
    for (const row of ['[id="off-own%3Aa"]', '[id="off-christmas%402026"]']) {
      await tt.click(row);
      await tt.click('dialog .btn-danger-quiet');
      await tt.noDialog();
      assert.notDeepEqual(await tt.saved(), before, row);
      await undo();
      assert.deepEqual(await tt.saved(), before, row);
      assert.ok(await tt.has(row), row);
    }
  });

  for (const key of ['z', 'ئ']) {
    test(`Ctrl+Z does the same, with the ${key} of the keyboard`, async () => {
      await tt.open({ state: person() });
      const before = await tt.saved();
      await tt.click('#switch');
      assert.notDeepEqual(await tt.saved(), before);
      await tt.browser.press(key, { ctrl: true });
      assert.deepEqual(await tt.saved(), before);
      // There is nothing more to undo.
      await tt.browser.press(key, { ctrl: true });
      assert.deepEqual(await tt.saved(), before);
    });
  }

  test('Ctrl+Z in a field only undoes the typing', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#switch');
    await tt.run(() => document.getElementById('name').focus());
    const before = await tt.saved();
    await tt.browser.press('z', { ctrl: true });
    assert.ok(await tt.has('#undo'));
    assert.deepEqual(await tt.saved(), before);
  });

  test('Ctrl+Z changes nothing behind an open dialog', async () => {
    await tt.open({ state: person() });
    await tt.click('#switch');
    await tt.click(`#day-${TUESDAY}`);
    const before = await tt.saved();
    // As after a click beside the fields.
    await tt.run(() => document.activeElement.blur());
    await tt.browser.press('z', { ctrl: true });
    assert.deepEqual(await tt.saved(), before);
    assert.ok(await tt.has('dialog[open]'));
  });

  test('the key press without a key that browsers send when they fill in a name does no harm', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#switch');
    await tt.run(() => document.getElementById('name').dispatchEvent(new Event('keydown', { bubbles: true })));
    assert.ok(await tt.has('#undo'));
  });

  test('stays on the screen while the mouse or the keyboard is on it', async () => {
    await tt.open({ state: person() });
    // Messages go after some seconds. Here the test says when those are over.
    await tt.run(() => {
      const { setTimeout: real } = globalThis;
      const { test: page } = globalThis;
      page.later = [];
      globalThis.setTimeout = (run, ms) => (ms >= 1000 ? page.later.push(run) && 0 : real(run, ms));
    });
    const secondsPass = () => tt.run(() => { for (const run of globalThis.test.later.splice(0)) run(); });
    await tt.click('#switch');
    await tt.browser.point('.toast-box span');
    await secondsPass();
    assert.ok(await tt.has('#undo'), 'under the mouse');
    await tt.run(() => document.getElementById('undo').focus());
    await tt.browser.point(null);
    await secondsPass();
    assert.ok(await tt.has('#undo'), 'with the focus');
    await tt.run(() => document.getElementById('switch').focus());
    await secondsPass();
    assert.equal(await tt.has('#undo'), false);
  });

  test('is no longer offered once another window has changed something', async () => {
    await tt.open({ state: person() });
    await tt.click(`#day-${TUESDAY}`);
    await tt.fill(endOf(1), '12:00');
    await tt.submit();
    await tt.noDialog();
    assert.ok(await tt.has('#toast button'));
    await tt.run(() => {
      const state = JSON.parse(localStorage.getItem('teamtime:data'));
      localStorage.setItem('teamtime:data', JSON.stringify({ ...state, name: 'Changed there' }));
      dispatchEvent(new StorageEvent('storage', { key: 'teamtime:data' }));
    });
    assert.equal(await tt.has('#toast button'), false);
    assert.equal((await tt.saved()).name, 'Changed there');
  });
});

describe('reminders', () => {
  const notes = () => tt.run(() => globalThis.test.notes.map(({ title, tag }) => [tag, title]));
  const turnOn = async (options) => {
    await tt.open({ ...options, tab: 'settings' });
    await tt.click('#reminders');
    await tt.until(() => document.getElementById('reminders').checked && globalThis.test.notes.length === 1);
    await tt.run(() => { globalThis.test.notes = []; });
  };

  test('are off at first, and turning them on shows what one looks like', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    assert.equal(await tt.run(() => document.getElementById('reminders').checked), false);
    await tt.click('#reminders');
    await tt.until(() => globalThis.test.notes.length === 1);
    await tt.reload();
    assert.equal(await tt.run(() => document.getElementById('reminders').checked), true);
    await tt.click('#reminders');
    await tt.reload();
    assert.equal(await tt.run(() => document.getElementById('reminders').checked), false);
  });

  test('stay off when the browser blocks them, and the message says what to do', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => { globalThis.test.allowNotifications = false; });
    await tt.click('#reminders');
    await tt.until(() => document.getElementById('toast').innerText !== '');
    assert.equal(await tt.run(() => document.getElementById('reminders').checked), false);
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:reminders')), null);
  });

  test('say once when the day’s hours are done', async () => {
    await turnOn({ state: person({ active: { day: TODAY, in: 540 } }), time: '18:50' });
    await tt.pass(9);
    assert.deepEqual(await notes(), []);
    await tt.pass(1);
    assert.equal((await notes()).length, 1);
    assert.match((await notes())[0][1], /^Today’s 10h are done/);
    await tt.pass(30);
    await tt.reload();
    assert.deepEqual(await notes(), []);
  });

  test('say once that the clock isn’t running when work usually has begun', async () => {
    const state = person();
    for (const day of ['2026-12-13', '2026-12-14', TUESDAY]) state.days[day] = [{ in: 540, out: 1020 }];
    await turnOn({ state, time: '09:10' });
    await tt.pass(4);
    assert.deepEqual(await notes(), []);
    await tt.pass(1);
    assert.deepEqual((await notes()).map(([tag]) => tag), [`start ${TODAY}`]);
    await tt.pass(60);
    assert.equal((await notes()).length, 1);
  });

  test('are never shown to someone who didn’t turn them on', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }), time: '16:59' });
    await tt.pass(5);
    assert.deepEqual(await notes(), []);
  });

  test('are forgotten when everything is erased', async () => {
    await turnOn({ state: person() });
    await tt.click('#erase');
    await tt.submit();
    await tt.until(() => document.getElementById('app').dataset.tab === 'setup');
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:reminders')), null);
  });
});

describe('nothing gets lost while the page changes', () => {
  // Edge and Chrome say this a moment after the page has loaded.
  const canInstall = () => tt.run(() => globalThis.test.canInstall());

  test('a click during which a minute passes and the team’s settings arrive', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }) });
    await tt.click(`#day-${TUESDAY}`, { during: () => tt.pass(1) });
    await tt.until(() => document.querySelector('dialog[open]'));
    await tt.browser.press('Escape');
    // The page still shows the new minute, only a moment later.
    await tt.shows(`#day-${TODAY} .row-hours`, /^1h 1m/);
  });

  // On a Mac the menu of a right click opens on the press, and the page never hears of the release.
  for (const [what, event] of [['a right click on a Mac', 'contextmenu'], ['leaving the window with the button down', 'blur']]) {
    test(`the page goes on updating after ${what}`, async () => {
      await tt.open({ state: person({ active: { day: TODAY, in: 540 } }) });
      await tt.run((type) => {
        document.querySelector('.total').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        const from = type === 'blur' ? window : document.querySelector('.total');
        from.dispatchEvent(new Event(type, { bubbles: type !== 'blur' }));
      }, event);
      await tt.pass(5);
      await tt.shows(`#day-${TODAY} .row-hours`, /^1h 5m/);
    });
  }

  test('a click and half-typed text in Settings, when a minute passes and the browser can install the app', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => { document.getElementById('name').focus(); });
    await tt.browser.type('Lin');
    await tt.pass(1);
    await canInstall();
    await tt.browser.type('a');
    assert.ok(await tt.has('#install'));
    await tt.click('#erase', { during: canInstall });
    await tt.until(() => document.querySelector('dialog[open]'));
    assert.equal((await tt.saved()).name, 'LinaSami');
  });

  test('putting the install offer away keeps it away', async () => {
    await tt.open({ state: person() });
    await tt.run(() => { localStorage.removeItem('teamtime:install-dismissed'); });
    await canInstall();
    await tt.click('#not-now');
    assert.equal(await tt.has('#install'), false);
    await canInstall();
    assert.equal(await tt.has('#install'), false);
  });
});

describe('days off', () => {
  const add = async (from, to) => {
    await tt.click('#add-off');
    await tt.fill('#off-name', 'Family trip');
    await tt.fill('#off-from', from);
    await tt.fill('#off-to', to);
    await tt.submit();
  };

  test('days off can be added, changed and removed', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await add('2026-12-21', '2026-12-23');
    await tt.noDialog();
    const [off] = (await tt.saved()).daysOff;
    assert.deepEqual(off, { id: off.id, name: 'Family trip', kind: 'vacation', from: '2026-12-21', to: '2026-12-23', yearly: false });

    const row = `[id="off-${encodeURIComponent(`own:${off.id}`)}"]`;
    await tt.click(row);
    await tt.fill('#off-to', '2026-12-22');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).daysOff[0].to, '2026-12-22');

    await tt.click(row);
    await tt.click('dialog .btn-danger-quiet');
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).daysOff, []);
  });

  // Vacation days count from January 1, so days off taken before the start date must be there too, newest first.
  test('days off from before you started counting, and from last year, are listed under Earlier', async () => {
    const state = person({
      daysOff: [{ id: 'old', name: 'Old trip', kind: 'vacation', from: '2025-11-03', to: '2025-11-05', yearly: false }],
      marks: { '2026-07-26': 'vacation' },
    });
    await tt.open({ state, tab: 'daysOff' });
    await add('2026-11-29', '2026-11-30');
    await tt.noDialog();
    await tt.click('details summary');
    const rows = await tt.run(() => [...document.querySelectorAll('details .off')].map((el) => el.innerText.replace(/\s+/g, ' ').trim()));
    assert.equal(rows.length, 3, rows.join(' | '));
    assert.match(rows[0], /^Family trip November 29 – 30/);
    assert.match(rows[1], /^Vacation Sunday, July 26/);
    assert.match(rows[2], /^Old trip November 3 – 5/);
    assert.equal(await tt.text('details h4'), '2025');
    assert.match(await tt.text('.allowance'), /3 taken/);
  });

  test('the last day follows the first day until you choose one', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await tt.click('#add-off');
    const lastDay = () => tt.run(() => document.getElementById('off-to').value);
    await tt.fill('#off-from', '2026-12-01');
    assert.equal(await lastDay(), '2026-12-01');
    await tt.fill('#off-to', '2026-12-03');
    await tt.fill('#off-from', '2026-12-02');
    assert.equal(await lastDay(), '2026-12-03');
    await tt.fill('#off-from', '2026-12-05');
    assert.equal(await lastDay(), '2026-12-05');
  });

  test('someone who started counting this year is told that earlier days off can be added too', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    assert.ok(await tt.has('#earlier-note'));
    assert.match(await tt.text('#earlier-note'), /earlier in 2026/);
    await add('2026-11-29', '2026-11-30');
    await tt.noDialog();
    assert.equal(await tt.has('#earlier-note'), false);
    await tt.open({ state: person({ startDate: '2025-06-01' }), tab: 'daysOff' });
    assert.equal(await tt.has('#earlier-note'), false);
  });

  test('a year typed as 26 means 2026', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await add('0026-12-21', '0026-12-22');
    await tt.noDialog();
    const [{ from, to }] = (await tt.saved()).daysOff;
    assert.deepEqual([from, to], ['2026-12-21', '2026-12-22']);
    await tt.reload();
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'daysOff');
  });

  test('dates in the wrong order are explained', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await add('2026-12-23', '2026-12-23');
    await tt.noDialog();
    await tt.click('#add-off');
    await tt.run(() => {
      document.getElementById('off-from').value = '2026-12-25';
      document.getElementById('off-to').value = '2026-12-24';
    });
    await tt.submit();
    assert.deepEqual(await problems(), ['The last day must be on or after the first day.']);
    assert.equal((await tt.saved()).daysOff.length, 1);
  });

  test('a holiday can be moved for a year, skipped and put back', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    const row = `[id="off-${encodeURIComponent('christmas@2026')}"]`;
    await tt.click(row);
    await tt.fill('#off-from', '2026-12-24');
    await tt.fill('#off-to', '2026-12-24');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).changes, { 'christmas@2026': { from: '2026-12-24', to: '2026-12-24' } });

    await tt.click(row);
    await tt.click('dialog .btn-danger-quiet');
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).changes, { 'christmas@2026': null });

    await tt.click(`[id="back-${encodeURIComponent('christmas@2026')}"]`);
    assert.deepEqual((await tt.saved()).changes, {});
  });
});

describe('settings', () => {
  test('a new plan starts this week, and earlier weeks keep theirs', async () => {
    const state = person({ plans: [{ from: '2026-11-29', minutes: [330, 510, 480, 480, 600, 0, 0] }] });
    await tt.open({ state, tab: 'settings' });
    await tt.fill('#plan-4', 480);
    const saved = await tt.saved();
    assert.deepEqual(saved.plans, [...state.plans, { from: '2026-12-13', minutes: [330, 510, 480, 480, 480, 0, 0] }]);
  });

  test('switching to Arabic turns the page around, and back', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#lang-ar');
    await tt.until(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar');
    assert.equal(await tt.text('#tab-week'), 'الأسبوع');
    await tt.click('#lang-en');
    await tt.until(() => document.documentElement.dir === 'ltr');
    assert.equal(await tt.text('#tab-week'), 'Week');
  });

  test('a backup brings everything back after erasing', async () => {
    const state = person({ name: 'Rana', marks: { '2026-12-09': 'sick' } });
    await tt.open({ state, tab: 'settings' });
    await tt.click('#save-backup');
    await tt.until(() => globalThis.test.files.length === 1);
    const { name, text } = await tt.run(async () => ({ name: globalThis.test.files[0].name, text: await globalThis.test.files[0].text() }));
    assert.equal(name, `TeamTime-backup-${TODAY}.json`);
    const saved = await tt.saved();
    assert.ok(saved.lastBackup);

    await tt.click('#erase');
    await tt.submit();
    await tt.until(() => document.getElementById('app').dataset.tab === 'setup');
    assert.equal(await tt.saved(), null);

    await tt.run((content) => { globalThis.test.chosenFile = content; }, text);
    await tt.click('#restore-backup');
    await tt.until(() => document.getElementById('app').dataset.tab !== 'setup');
    assert.deepEqual(await tt.saved(), saved);
  });

  test('a file that isn’t a backup changes nothing', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    const before = await tt.saved();
    await tt.run(() => { globalThis.test.chosenFile = '{"app":"Something else"}'; });
    await tt.click('#restore-backup');
    await tt.until(() => document.getElementById('toast').innerText !== '');
    assert.deepEqual(await tt.saved(), before);
  });
});

describe('sharing rules', () => {
  const link = async () => {
    await tt.open({ state: person({ name: 'Secret', freeMinutes: 120, vacationDays: 15 }), tab: 'settings' });
    await tt.click('#copy-link');
    const copied = await tt.run(() => globalThis.test.copied);
    return copied.slice(copied.indexOf('#'));
  };

  test('the link has the rules and nothing personal, and a new person starts with them', async () => {
    const hash = await link();
    const rules = Buffer.from(hash.slice('#rules='.length), 'base64url').toString();
    assert.doesNotMatch(rules, /Secret|"days"|"in"/);

    await tt.open({ tab: hash });
    assert.ok(await tt.has('#from-link'));
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    const saved = await tt.saved();
    assert.deepEqual(saved.plans[0].minutes, person().plans[0].minutes);
    assert.equal(saved.vacationDays, 15);
    assert.equal(saved.freeMinutes, 120);
  });

  test('someone with hours is asked first, and keeps their hours', async () => {
    const hash = await link();
    const state = person({ plans: [{ from: '2026-12-13', minutes: [480, 480, 480, 480, 480, 0, 0] }] });
    await tt.open({ state, tab: hash });
    await tt.until(() => document.querySelector('dialog[open] .rules'));
    await tt.submit();
    await tt.noDialog();
    const saved = await tt.saved();
    assert.deepEqual(saved.days, state.days);
    assert.deepEqual(saved.plans.at(-1).minutes, person().plans[0].minutes);
    assert.equal(saved.vacationDays, 15);
  });

  test('a broken link says so and changes nothing', async () => {
    await tt.open({ state: person(), tab: '#rules=broken' });
    await tt.until(() => document.getElementById('toast').innerText !== '');
    assert.equal((await tt.saved()).vacationDays, 10);
  });
});

describe('the rest', () => {
  test('the link under the days off opens the list of holidays in Settings', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await tt.click('#to-holidays');
    await tt.until(() => document.getElementById('app').dataset.tab === 'settings');
    const top = await tt.run(() => document.getElementById('office-holidays').getBoundingClientRect().top);
    assert.ok(top > 50 && top < 120, `the list starts at ${top}`);
    assert.equal(await tt.run(() => document.activeElement.id), 'office-holidays');
  });

  test('the month can be exported as an Excel file', async () => {
    await tt.open({ state: person(), tab: 'month' });
    await tt.click('#export');
    await tt.until(() => globalThis.test.files.length === 1);
    const file = await tt.run(async () => {
      const [saved] = globalThis.test.files;
      return { name: saved.name, start: [...new Uint8Array(await saved.arrayBuffer()).slice(0, 4)], size: saved.size };
    });
    assert.equal(file.name, 'TeamTime-Sami-2026-12.xlsx');
    assert.deepEqual(file.start, [0x50, 0x4b, 3, 4], 'an Excel file is a ZIP archive');
    assert.ok(file.size > 2000);
  });

  test('the arrows move between weeks, and the button comes back', async () => {
    await tt.open({ state: person() });
    const title = await tt.text('#view-title');
    await tt.click('#step-back');
    assert.notEqual(await tt.text('#view-title'), title);
    await tt.click('#step-now');
    assert.equal(await tt.text('#view-title'), title);
  });

  test('a change in another window shows here at once', async () => {
    await tt.open({ state: person() });
    await tt.run(() => {
      const state = JSON.parse(localStorage.getItem('teamtime:data'));
      state.name = 'Changed elsewhere';
      localStorage.setItem('teamtime:data', JSON.stringify(state));
      dispatchEvent(new StorageEvent('storage', { key: 'teamtime:data' }));
    });
    assert.match(await tt.text('.hello'), /Changed elsewhere/);
  });
});
