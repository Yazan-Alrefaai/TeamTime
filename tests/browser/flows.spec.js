// What people do in TeamTime, from the first visit to a backup, done in a real browser.
// The tests look at what was saved and at the controls' ids, so a new look doesn't break them.

import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { person, TEAM, teamTime, TODAY } from './teamtime.js';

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

  test('someone who started earlier says since when to count, and the plan goes back as far', async () => {
    await tt.open();
    const startDate = () => tt.run(() => document.getElementById('start-date').value);
    assert.equal(await startDate(), TODAY);
    // The browser reports every digit of a year as it's typed. A day in the future, or none at all, becomes today.
    for (const typed of [['0002-12-18', '0020-12-18', '0202-12-18', '2026-12-18'], ['2026-12-01', '']]) {
      for (const day of typed) await tt.fill('#start-date', day);
      assert.equal(await startDate(), typed.at(-1), 'the box is left alone while someone types');
      await tt.run(() => document.getElementById('start-date').blur());
      assert.equal(await startDate(), TODAY);
    }
    await tt.fill('#start-date', '2026-12-01');
    await tt.fill('#week-start', 1);
    assert.equal(await startDate(), '2026-12-01');
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    const saved = await tt.saved();
    assert.equal(saved.startDate, '2026-12-01');
    assert.deepEqual(saved.plans.map((p) => p.from), ['2026-11-30']);
    assert.equal(await tt.has('#before-start'), false, 'this whole week counts');
  });

  test('the week says why days before the start don’t count, and leads to where that is changed', async () => {
    await tt.open({ state: person({ startDate: TODAY, days: {} }) });
    assert.match(await tt.text('#before-start'), /before December 17 aren’t counted/);
    await tt.click('#before-start a');
    await tt.until(() => document.getElementById('app').dataset.tab === 'settings');
    assert.equal(await tt.run(() => document.activeElement.id), 'start-date');
    // Nothing to say about a week that counts from its first workday on.
    await tt.open({ state: person({ startDate: '2026-12-13' }) });
    assert.equal(await tt.has('#before-start'), false);
  });

  test('hours that can’t be read are kept, and the setup page says so', async () => {
    await tt.open({ storage: { 'teamtime:data': '{"version":1,"name":' } });
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'setup');
    assert.ok(await tt.has('.setup .notice'));
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:data')), '{"version":1,"name":');
    assert.equal(await tt.run(() => localStorage.getItem('teamtime:damaged')), '{"version":1,"name":');
  });

  test('that message names the button to press, which is just below it, in both languages', async () => {
    await tt.open({ storage: { 'teamtime:data': '{"version":1,"name":' } });
    for (const lang of ['en', 'ar']) {
      await tt.click(`#lang-${lang}`);
      const { notice, name, gap } = await tt.run(() => {
        const message = document.querySelector('.setup .notice');
        const restore = document.getElementById('restore-backup');
        return { notice: message.textContent, name: restore.textContent, gap: restore.getBoundingClientRect().top - message.getBoundingClientRect().bottom };
      });
      assert.ok(notice.includes(name), notice);
      assert.doesNotMatch(notice, /bottom|أسفل/);
      assert.ok(gap >= 0 && gap < 80, `the button is ${gap}px below the message`);
    }
  });
});

describe('starting out while the team’s settings are missing or late', () => {
  const TEAM_PLAN = [600, 420, 360, 360, 360, 0, 300];
  const plan = () => tt.run(() => Array.from({ length: 7 }, (_, i) => Number(document.getElementById(`plan-${i}`).value)));
  const serve = async (team) => {
    await tt.offline();
    await tt.online('app', { 'team.json': team });
  };
  const visit = async (team) => {
    await serve(team);
    await tt.open();
  };
  const begin = async () => {
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    return tt.saved();
  };
  after(() => serve(undefined));

  test('a file that can’t be read is mentioned, and trying again brings the team’s settings', async () => {
    await visit('not json at all');
    assert.match(await tt.text('#team-notice'), /haven’t arrived/);
    await tt.click('#team-button');
    await tt.shows('#toast', /still can’t be loaded/);
    await serve(JSON.stringify(TEAM));
    await tt.click('#team-button');
    await tt.until(() => document.getElementById('team-notice').hidden);
    assert.deepEqual(await plan(), TEAM_PLAN);
    const saved = await begin();
    assert.deepEqual(saved.plans[0].minutes, TEAM_PLAN);
    assert.equal(saved.vacationDays, 10);
    assert.equal(saved.freeMinutes, 240);
    assert.deepEqual(saved.festivals, TEAM.festivals);
  });

  test('settings that come late fill in a form nobody has changed, and keep its language', async () => {
    let arrive;
    await visit(new Promise((done) => { arrive = done; }));
    assert.match(await tt.text('#team-notice'), /haven’t arrived/);
    await tt.click('#lang-ar');
    arrive(JSON.stringify(TEAM));
    await tt.until(() => document.getElementById('plan-0').value === '600');
    assert.ok(await tt.run(() => document.getElementById('team-notice').hidden));
    const saved = await begin();
    assert.equal(saved.lang, 'ar');
    assert.deepEqual(saved.plans[0].minutes, TEAM_PLAN);
    assert.equal(saved.vacationDays, 10);
  });

  test('settings that come late are only offered to someone who has already chosen something', async () => {
    let arrive;
    await visit(new Promise((done) => { arrive = done; }));
    await tt.fill('#plan-5', 240);
    await tt.run(() => { document.getElementById('name').focus(); });
    await tt.browser.type('Li');
    arrive(JSON.stringify(TEAM));
    await tt.shows('#team-notice', /have arrived/);
    await tt.browser.type('na');
    assert.equal((await plan())[5], 240, 'nothing changes by itself');
    await tt.click('#team-button');
    assert.deepEqual(await plan(), TEAM_PLAN);
    assert.ok(await tt.run(() => document.getElementById('team-notice').hidden));
    const saved = await begin();
    assert.equal(saved.name, 'Lina');
    assert.deepEqual(saved.plans[0].minutes, TEAM_PLAN);
  });

  test('nothing is said when the settings are there', async () => {
    await visit(JSON.stringify(TEAM));
    assert.ok(await tt.run(() => document.getElementById('team-notice').hidden));
  });
});

describe('opening TeamTime when something in the storage is wrong', () => {
  test('a damaged copy of the team’s settings is replaced, and the hours are there', async () => {
    await tt.open({ state: person(), storage: { 'teamtime:team': '{"weekStartsOn":' } });
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'week');
    assert.match(await tt.text('.total'), /30h 10m/);
    await tt.until(() => localStorage.getItem('teamtime:team')?.endsWith('}'));
  });

  test('with a full storage, the hours can still be seen', async () => {
    await tt.open({ state: person() });
    await tt.run(() => globalThis.test.breakStorage('full'));
    await tt.reload();
    assert.match(await tt.text('.total'), /30h 10m/);
  });

  test('with a full storage, a backup still says it was saved', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => globalThis.test.breakStorage('full'));
    await tt.click('#save-backup');
    await tt.shows('#toast', /^Backup saved.*storage is full/);
    const file = await tt.run(() => globalThis.test.files[0].text());
    assert.deepEqual(JSON.parse(file).data.days, person().days);
  });

  test('with a full storage, the install offer can still be put away', async () => {
    await tt.open({ state: person() });
    await tt.run(() => {
      localStorage.removeItem('teamtime:install-dismissed');
      globalThis.test.breakStorage('full');
      globalThis.test.canInstall();
    });
    await tt.click('#not-now');
    assert.equal(await tt.has('#install'), false);
    await tt.run(() => globalThis.test.canInstall());
    assert.equal(await tt.has('#install'), false);
  });

  test('with a full storage, reminders stay off, and the message says why', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => globalThis.test.breakStorage('full'));
    await tt.click('#reminders');
    await tt.shows('#toast', /^Couldn’t save/);
    assert.equal(await tt.run(() => document.getElementById('reminders').checked), false);
    assert.deepEqual(await tt.run(() => globalThis.test.notes), [], 'no notification says that they are on');
    assert.match(await tt.run(() => globalThis.test.errors.splice(0).join()), /^console: .*storage is full/);
  });

  test('if TeamTime can’t open, the page says that the hours are still there', async () => {
    await tt.open({ state: person() });
    await tt.run(() => {
      globalThis.test.breakStorage('unreadable');
      globalThis.old = true;
      location.reload();
    });
    await tt.until(() => !globalThis.old && document.querySelector('#app h1'));
    assert.match(await tt.text('#app'), /couldn’t open.*hours haven’t been deleted/i);
    assert.match(await tt.run(() => globalThis.test.errors.splice(0).join()), /storage is unreadable/, 'the reason is in the console');
    await tt.run(() => sessionStorage.removeItem('test:storage'));
    await tt.click('#reload');
    await tt.until(() => document.getElementById('app')?.dataset.tab === 'week');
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
    assert.equal(await tt.text('#toast'), 'Backup saved.');

    await tt.click('#erase');
    await tt.submit();
    await tt.until(() => document.getElementById('app').dataset.tab === 'setup');
    assert.equal(await tt.saved(), null);

    await tt.run((content) => { globalThis.test.chosenFile = content; }, text);
    await tt.click('#restore-backup');
    await tt.until(() => document.getElementById('app').dataset.tab !== 'setup');
    assert.deepEqual(await tt.saved(), saved);
  });

  test('restoring over other hours says whose backup it is and from when, and can be undone', async () => {
    const lastBackup = new Date(2026, 10, 3, 12).getTime();
    const backup = (changes) => JSON.stringify({ app: 'TeamTime', savedAt: '2026-11-03T10:00:00Z', data: person({ lastBackup, ...changes }) });
    const choose = async (text) => {
      await tt.run((content) => { globalThis.test.chosenFile = content; }, text);
      await tt.click('#restore-backup');
      await tt.until(() => document.querySelector('dialog[open]'));
      return tt.text('dialog .dialog-body');
    };
    await tt.open({ state: person(), tab: 'settings' });
    const before = await tt.saved();
    const about = await choose(backup({ name: 'Rana', days: { '2026-11-01': [], '2026-11-02': [{ in: 540, out: 600 }] } }));
    assert.match(about, /Rana/);
    assert.match(about, /Saved November 3\b/);
    assert.match(about, /1 day, up to November 2\b/);
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).name, 'Rana');
    assert.equal(await tt.run(() => document.getElementById('name').value), 'Rana');

    await undo();
    assert.deepEqual(await tt.saved(), before);
    assert.equal(await tt.run(() => document.getElementById('name').value), 'Sami', 'Settings shows it too');

    // One without a name, a date or any hours.
    assert.match(await choose(backup({ name: '', lastBackup: null, days: {} })), /^Hours No hours recorded The backup will replace/);
    await tt.browser.press('Escape');
    await tt.noDialog();
    assert.deepEqual(await tt.saved(), before);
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

describe('two windows', () => {
  /** What another window saves: these fields of the state. */
  const elsewhere = (changes) => tt.run((more) => {
    const state = JSON.parse(localStorage.getItem('teamtime:data'));
    localStorage.setItem('teamtime:data', JSON.stringify({ ...state, ...more }));
    dispatchEvent(new StorageEvent('storage', { key: 'teamtime:data' }));
  }, changes);
  const stopped = () => ({ active: null, days: { ...person().days, [TODAY]: [{ in: 540, out: 600 }] } });

  test('a day changed in the other one is not overwritten by the dialog open in this one', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 540 } }) });
    await tt.click('#fix-day');
    await tt.click('#day-kind-sick');
    await elsewhere(stopped());
    await tt.noDialog();
    await tt.shows('#toast', /December 17.*changed in another window/);
    const saved = await tt.saved();
    assert.deepEqual(saved.days[TODAY], [{ in: 540, out: 600 }]);
    assert.deepEqual(saved.marks, {});

    // Opened again, it has the new hours, and marking the day keeps them.
    await tt.click(`#day-${TODAY}`);
    await tt.click('#day-kind-sick');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days[TODAY], [{ in: 540, out: 600 }]);
    assert.deepEqual((await tt.saved()).marks, { [TODAY]: 'sick' });
  });

  test('a change to anything else leaves the dialog and what was typed in it', async () => {
    await tt.open({ state: person() });
    await tt.click(`#day-${TUESDAY}`);
    await tt.fill(startOf(1), '09:30');
    await elsewhere({ name: 'Changed there', active: { day: TODAY, in: 590, since: 0 } });
    await tt.submit();
    await tt.noDialog();
    const saved = await tt.saved();
    assert.equal(saved.days[TUESDAY][0].in, 570);
    assert.equal(saved.name, 'Changed there');
    // The dialog is closed, so the next change has nothing to say.
    await elsewhere({ days: {} });
    assert.equal(await tt.text('#toast'), '');
  });

  test('when the other one answers when they left, this one stops asking', async () => {
    await tt.open({ state: person({ active: { day: '2026-12-16', in: 1050 } }) });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await elsewhere({ active: null });
    await tt.noDialog();
    assert.equal((await tt.saved()).active, null);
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
