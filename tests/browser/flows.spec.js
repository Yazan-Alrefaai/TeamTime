// What people do in TeamTime, from the first visit to a backup, done in a real browser.
// The tests look at what was saved and at the controls' ids, so a new look doesn't break them.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, describe, test } from 'node:test';
import { person, TEAM, teamTime, TODAY } from './teamtime.js';

const tt = teamTime();
const SUNDAY = '2026-12-13';
const MONDAY = '2026-12-14';
const TUESDAY = '2026-12-15';
const WEDNESDAY = '2026-12-16';
const startOf = (n) => `dialog .entry:nth-child(${n}) input:first-of-type`;
const endOf = (n) => `dialog .entry:nth-child(${n}) input:last-of-type`;
const problems = () => tt.run(() => [...document.querySelectorAll('dialog .error')].map((p) => p.textContent).filter(Boolean));
const undo = () => tt.click('#toast button');
/** A time on a day, as the milliseconds the app saves. */
const msAt = (day, time) => new Date(`${day}T${time}:00`).getTime();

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

  test('that message goes once hours are saved, and doesn’t come back when everything is erased', async () => {
    await tt.open({ storage: { 'teamtime:data': '{"version":1,"name":' } });
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    await tt.toTab('settings');
    await tt.click('#erase');
    await tt.submit();
    await tt.until(() => document.getElementById('app').dataset.tab === 'setup');
    const notices = await tt.run(() => [...document.querySelectorAll('.setup .notice')].filter((el) => !el.hidden).map((el) => el.textContent));
    assert.equal(notices.some((text) => /couldn’t be read/.test(text)), false, notices.join(' | '));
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

  test('the next morning nobody can say they are still working, and Stop work asks when they left', async () => {
    await tt.open({ state: running(WEDNESDAY, 540), time: '08:30' });
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    assert.equal(await tt.text('dialog footer'), 'Cancel Save hours');
    await tt.click('dialog footer button[type=button]');
    await tt.noDialog();
    assert.equal((await tt.saved()).active.stillWorkingAt, undefined);
    await tt.pass(20);
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.browser.press('Escape');
    await tt.noDialog();
    await tt.click('#switch');
    await tt.fill('#left-at', '17:00');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days, { [WEDNESDAY]: [{ in: 540, out: 1020 }] });
  });

  test('the time TeamTime was last open stays the same until the clock is stopped', async () => {
    const seen = String(msAt(WEDNESDAY, '17:20'));
    await tt.open({ state: running(WEDNESDAY, 540), time: '08:30', storage: { 'teamtime:seen': seen } });
    const offer = () => tt.text('dialog[open] #use-last-open');
    const dismiss = async () => {
      assert.equal(await offer(), 'Use 5:20 PM, when TeamTime was last open');
      await tt.browser.press('Escape');
      await tt.noDialog();
    };
    await tt.until(() => document.querySelector('dialog[open]'));
    await dismiss();
    await tt.click('#switch');
    await dismiss();
    await tt.pass(20);
    await tt.until(() => document.querySelector('dialog[open]'));
    await dismiss();
    await tt.reload();
    await tt.until(() => document.querySelector('dialog[open]'));
    await tt.click('#use-last-open');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).days[WEDNESDAY], [{ in: 540, out: 1040 }]);
  });

  test('a window that stayed open all along doesn’t say when it was last open', async () => {
    await tt.open({ state: running(TODAY, 540), time: '21:35' });
    for (let i = 0; i < 4; i += 1) await tt.pass(10);
    await tt.until(() => document.querySelector('dialog[open] #left-at'));
    await tt.browser.press('Escape');
    await tt.noDialog();
    await tt.click('#switch');
    assert.equal(await tt.has('dialog[open] #left-at'), true);
    assert.equal(await tt.has('#use-last-open'), false);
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

describe('a night shift', () => {
  const before = { [SUNDAY]: [{ in: 540, out: 870 }], [MONDAY]: [{ in: 540, out: 1050 }], [TUESDAY]: [{ in: 540, out: 1020 }] };
  const night = (minute, changes) => person({ days: before, active: { day: WEDNESDAY, in: minute }, ...changes });

  test('after midnight its day is not behind yet', async () => {
    await tt.open({ state: night(1320), time: '02:00' });
    assert.equal(await tt.text(`#day-${WEDNESDAY} .row-hours`), '4h of 8h');
    assert.equal(await tt.text('.total-standing'), 'On plan');
    assert.deepEqual(await tt.run(() => [...document.querySelectorAll('.sum-standing')].map((p) => p.textContent)), ['On plan', 'On plan']);
    await tt.pass(4 * 60);
    await tt.click('#switch');
    assert.equal(await tt.text(`#day-${WEDNESDAY} .row-hours`), '8h of 8h');
  });

  test('last week isn’t finished while its last shift runs', async () => {
    const saturday = '2026-12-12';
    // Thursday is as long as its plan, so only the shift makes a difference.
    const days = { '2026-12-10': [{ in: 540, out: 1140 }] };
    await tt.open({ state: person({ days, startDate: '2026-12-10', active: { day: saturday, in: 1320 } }), day: SUNDAY, time: '02:00' });
    await tt.click('#step-back');
    assert.equal(await tt.text('.total-standing'), '4h ahead of plan');
    await tt.click('#switch');
    assert.equal(await tt.text('.total-standing'), '4h over plan');
  });

  test('the panel names the day the clock belongs to', async () => {
    await tt.open({ state: night(1260), time: '01:30' });
    assert.equal(await tt.text('.hint'), '3h 30m to go, full day at 5:00 AM');
    assert.equal(await tt.text('#fix-day'), 'Edit Wednesday’s hours');
    await tt.pass(3 * 60 + 30);
    assert.equal(await tt.text('.hint'), 'Wednesday’s 8h are done');
    await tt.pass(60);
    assert.equal(await tt.text('.hint'), 'Wednesday’s 8h are done, plus 1h');
    await tt.click('#switch');
    assert.equal(await tt.text('#fix-day'), 'Edit today’s hours');

    await tt.open({ state: night(1260, { marks: { [WEDNESDAY]: 'holiday' } }), time: '01:30' });
    assert.equal(await tt.text('.hint'), 'No work was planned on Wednesday, so this is all extra');
  });

  test('a full day that is reached after midnight says it is the next day', async () => {
    await tt.open({ state: person({ active: { day: TODAY, in: 1200 } }), time: '20:30' });
    assert.equal(await tt.text('.hint'), '9h 30m to go, full day at 6:00 AM (next day)');
    await tt.open({ state: person({ active: { day: TODAY, in: 840 } }), time: '20:30' });
    assert.equal(await tt.text('.hint'), '3h 30m to go, full day at 12:00 AM', 'midnight is the end of today');
  });

  test('the week says when an end is on the next day', async () => {
    const days = { ...before, [WEDNESDAY]: [{ in: 540, out: 1020 }, { in: 1260, out: 1500 }] };
    await tt.open({ state: person({ days }) });
    assert.equal(await tt.text(`#day-${WEDNESDAY} .row-times`), '9:00 AM – 5:00 PM 9:00 PM – 1:00 AM (next day)');
  });

  const correct = async (start, end) => {
    await tt.click('#fix-day');
    await tt.fill(startOf(1), start);
    if (end) await tt.fill('#active-end', end);
  };

  test('someone who pressed Start after midnight moves the start back to last night', async () => {
    await tt.open({ state: person({ days: before, active: { day: TODAY, in: 60 } }), time: '01:30' });
    await correct('22:00');
    assert.match(await tt.text('dialog .entries'), /That’s yesterday, so these hours count for Wednesday, December 16\./);
    await tt.submit();
    await tt.noDialog();
    const saved = await tt.saved();
    assert.deepEqual(saved.active, { day: WEDNESDAY, in: 1320, since: msAt(WEDNESDAY, '22:00') });
    assert.deepEqual(saved.days, before);
    assert.equal(await tt.run(() => document.querySelector('.timer').textContent.slice(0, 4)), '3:30');
  });

  test('and can enter when they left at the same time', async () => {
    await tt.open({ state: person({ days: before, active: { day: TODAY, in: 10 } }), time: '09:00' });
    await correct('22:00', '06:00');
    await tt.submit();
    await tt.noDialog();
    const saved = await tt.saved();
    assert.equal(saved.active, null);
    assert.deepEqual(saved.days, { ...before, [WEDNESDAY]: [{ in: 1320, out: 1800 }] });
  });

  test('the message after saving names the day that was edited, also when the clock moved to last night', async () => {
    await tt.open({ state: person({ days: before, active: { day: TODAY, in: 60 } }), time: '02:00' });
    await correct('22:00');
    // Today's own mark goes with the same save.
    await tt.click('#day-kind-sick');
    await tt.submit();
    await tt.noDialog();
    assert.match(await tt.text('#toast'), /^Saved: Thursday, December 17\./);
    const saved = await tt.saved();
    assert.deepEqual([saved.active.day, saved.marks], [WEDNESDAY, { [TODAY]: 'sick' }]);
  });

  test('a start that is too far back or on top of other hours is explained', async () => {
    const days = { ...before, [WEDNESDAY]: [{ in: 780, out: 1380 }] };
    await tt.open({ state: person({ days, active: { day: TODAY, in: 60 } }), time: '01:30' });
    for (const end of [null, '01:15']) {
      await correct('22:00', end);
      await tt.submit();
      assert.deepEqual(await problems(), ['This overlaps other hours.']);
      await tt.browser.press('Escape');
      await tt.noDialog();
    }
    await tt.pass(9 * 60);
    await correct('11:00');
    await tt.submit();
    assert.deepEqual(await problems(), ['That’s later than now.']);
    assert.equal((await tt.saved()).active.in, 60);
  });

  test('moving the start back over last night’s hours is explained', async () => {
    const days = { ...before, [WEDNESDAY]: [{ in: 1260, out: 1560 }] };
    await tt.open({ state: person({ days, active: { day: TODAY, in: 540 } }) });
    await correct('01:00');
    await tt.submit();
    assert.deepEqual(await problems(), ['This overlaps other hours.']);
    assert.equal((await tt.saved()).active.in, 540);
    await tt.fill(startOf(1), '02:00');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).active.in, 120);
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

  test('is offered for longer than a message that only says something', async () => {
    await tt.open({ state: person(), tab: 'month' });
    await tt.run(() => {
      const { setTimeout: real } = globalThis;
      const { test: page } = globalThis;
      page.later = [];
      globalThis.setTimeout = (run, ms) => (ms >= 1000 ? page.later.push({ run, ms }) && 0 : real(run, ms));
    });
    const seconds = () => tt.run(() => globalThis.test.later.at(-1).ms / 1000);
    await tt.click('#switch');
    assert.ok(await tt.has('#undo'));
    assert.ok(await seconds() >= 15, 'enough to reach the button with the Tab key');
    assert.equal(await tt.run(() => document.getElementById('undo').getAttribute('aria-keyshortcuts')), 'Control+Z Meta+Z');
    await tt.click('#export');
    await tt.shows('#toast', /xlsx/);
    assert.ok(await seconds() <= 8);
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

  test('name the day of a shift that started yesterday', async () => {
    await turnOn({ state: person({ days: {}, active: { day: WEDNESDAY, in: 1320 } }), time: '05:50' });
    await tt.pass(10);
    assert.match((await notes())[0][1], /^Wednesday’s 8h are done/);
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
    // Saving one that is already over opens the list by itself.
    await tt.until(() => document.querySelector('details').open);
    const rows = await tt.run(() => [...document.querySelectorAll('details .off')].map((el) => el.innerText.replace(/\s+/g, ' ').trim()));
    assert.equal(rows.length, 3, rows.join(' | '));
    assert.match(rows[0], /^Family trip November 29 – 30/);
    assert.match(rows[1], /^Vacation Sunday, July 26/);
    assert.match(rows[2], /^Old trip November 3 – 5/);
    assert.equal(await tt.text('details h4'), '2025');
    assert.match(await tt.text('.allowance'), /3 taken/);
  });

  const shows = (selector) => tt.run((where) => Boolean(document.querySelector(where)?.checkVisibility()), selector);

  for (const [where, size, phone] of [['a laptop', [1280, 585], false], ['a phone', [360, 740, 2], true]]) test(`a day off that is already over is in sight once it is saved, on ${where}`, async () => {
    await tt.open({ state: person(), tab: 'daysOff', size, phone });
    await add('2026-12-14', '2026-12-14');
    await tt.noDialog();
    const inSight = async () => tt.until((where) => {
      const row = document.getElementById(where);
      if (!row?.checkVisibility()) return false;
      const { left, top, bottom, width } = row.getBoundingClientRect();
      // Nothing is over it either, such as the message that it was saved.
      const on = (y) => row.contains(document.elementFromPoint(left + width / 2, y));
      return document.getElementById('toast').innerText !== '' && on(top + 2) && on(bottom - 2);
    }, `off-${encodeURIComponent(`own:${(await tt.saved()).daysOff.at(-1).id}`)}`);
    await inSight();
    assert.ok(await tt.has('.off[data-new]'), 'the new row stands out');

    // The same with the Enter key, which draws the page while the dialog is still open.
    await tt.click('#earlier-summary');
    await tt.until(() => !document.getElementById('earlier').open);
    await tt.run(() => { scrollTo(0, 0); });
    await tt.click('#add-off');
    await tt.fill('#off-from', '2026-12-15');
    await tt.run(() => { document.querySelector('dialog form').requestSubmit(); });
    await tt.noDialog();
    await inSight();
    assert.equal(await tt.run(() => document.querySelectorAll('#earlier .off').length), 2);
  });

  test('the earlier days off stay open until you close them', async () => {
    const trip = { id: 'trip', name: 'Trip', kind: 'vacation', from: '2026-12-14', to: '2026-12-14', yearly: false };
    await tt.open({ state: person({ daysOff: [trip] }), tab: 'daysOff' });
    assert.equal(await shows('#earlier .off'), false);
    await tt.click('#earlier-summary');
    await tt.run(() => { document.getElementById('earlier-summary').focus(); });
    await tt.pass(1);
    assert.equal(await shows('#earlier .off'), true);
    assert.equal(await tt.run(() => document.activeElement.id), 'earlier-summary');
    await add('2026-12-21', '2026-12-21');
    await tt.noDialog();
    await tt.until(() => document.querySelectorAll('.off').length === 4);
    assert.equal(await shows('#earlier .off'), true);

    await tt.click('#earlier-summary');
    await tt.pass(1);
    assert.equal(await shows('#earlier .off'), false);
  });

  test('every day off you added is on the page, however far away, under its year', async () => {
    const off = (id, from, to = from) => ({ id, name: id, kind: 'vacation', from, to, yearly: false });
    await tt.open({ state: person({ daysOff: [off('Hajj', '2028-06-01', '2028-06-05'), off('Next winter', '2027-12-20', '2027-12-24'), off('Long ago', '2023-05-02')] }), tab: 'daysOff' });
    const list = () => tt.run(() => [...document.querySelectorAll('.view h3, .view h4, .view summary, .off-name b')].map((el) => el.textContent));
    assert.deepEqual(await list(), ['Coming up', 'Christmas', '2027', 'New Year’s Day', 'Next winter', '2028', 'Hajj', 'Earlier', '2023', 'Long ago']);

    // One with a wrong year can be seen, and removed.
    await add('2062-12-21', '2062-12-22');
    await tt.noDialog();
    await tt.until(() => document.querySelectorAll('.off').length === 6);
    assert.deepEqual((await list()).slice(6, 9), ['Hajj', '2062', 'Family trip']);
    await tt.click('.off[data-new]');
    await tt.click('dialog .btn-danger-quiet');
    await tt.noDialog();
    assert.equal((await tt.saved()).daysOff.length, 3);
  });

  test('a holiday moved to a wrong year is on the page under that year, and can be moved back', async () => {
    const row = `[id="off-${encodeURIComponent('christmas@2026')}"]`;
    for (const [lang, name, usual] of [['en', 'Christmas', 'Use the worked-out dates'], ['ar', 'عيد الميلاد', 'استخدام التواريخ المحسوبة']]) {
      // 2025 is a year that the page lists anyway, from before the person started.
      for (const day of ['2028-12-25', '2062-12-20', '2016-12-25', '2025-12-24', '2025-12-25', '9999-12-30']) {
        await tt.open({ state: person({ lang }), tab: 'daysOff' });
        await tt.click(row);
        await tt.fill('#off-from', day);
        await tt.submit();
        await tt.noDialog();
        await tt.until((where) => document.querySelector(where)?.checkVisibility(), row);
        const { heading, text } = await tt.run((where) => {
          const el = document.querySelector(where);
          return { heading: el.closest('ul').previousElementSibling.textContent, text: el.innerText.replace(/\s+/g, ' ') };
        }, row);
        assert.equal(heading, day.slice(0, 4));
        assert.ok(text.includes(name), text);
        // They are workdays, so it frees their hours. But 2025’s own Christmas has that day already.
        if (day !== '2025-12-25') assert.match(text, lang === 'en' ? /\dh( 30m)? off/ : /\d/, day);
        await tt.click(row);
        await tt.run((label) => [...document.querySelectorAll('dialog button')].find((b) => b.textContent === label).click(), usual);
        await tt.noDialog();
        assert.deepEqual((await tt.saved()).changes, {});
      }
    }
  });

  test('half a day off more than a year ahead is still half', async () => {
    for (const [lang, name, hours] of [['en', /Half-day vacation/, /4h 15m off/], ['ar', /إجازة لنصف يوم/, /4 س 15 د/]]) {
      await tt.open({ state: person({ lang, marks: { '2028-01-10': 'vacation' }, halfDays: ['2028-01-10'] }), tab: 'daysOff' });
      const text = await tt.text(`[id="off-${encodeURIComponent('mark:2028-01-10')}"]`);
      assert.match(text, name);
      assert.match(text, hours);
    }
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

  const valueOf = (id) => tt.run((where) => document.getElementById(where).value, id);
  const eid = `[id="off-${encodeURIComponent('eid-al-fitr@1448')}"]`;

  test('moving the first day of a holiday moves all of it', async () => {
    await tt.open({ state: person({ festivals: { 'eid-al-fitr': 3 } }), tab: 'daysOff' });
    await tt.click(eid);
    assert.deepEqual([await valueOf('off-from'), await valueOf('off-to')], ['2027-03-09', '2027-03-11']);
    await tt.fill('#off-from', '2027-03-10');
    assert.equal(await valueOf('off-to'), '2027-03-12');
    await tt.fill('#off-from', '2027-03-08');
    assert.equal(await valueOf('off-to'), '2027-03-10');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).changes, { 'eid-al-fitr@1448': { from: '2027-03-08', to: '2027-03-10' } });

    // Someone who chose the last day themselves keeps it.
    await tt.click(eid);
    await tt.fill('#off-to', '2027-03-12');
    await tt.fill('#off-from', '2027-03-09');
    assert.equal(await valueOf('off-to'), '2027-03-12');
  });

  const national = { id: 'n', name: 'National Day', kind: 'holiday', from: '2026-04-17', to: '2026-04-17', yearly: true };
  const rowOf = (key) => `[id="off-${encodeURIComponent(key)}"]`;

  test('a day off that repeats can be corrected in a later year without losing the earlier ones', async () => {
    await tt.open({ state: person({ daysOff: [national], startDate: '2026-01-01' }), tab: 'daysOff' });
    await tt.click(rowOf('own:n@2027'));
    assert.deepEqual([await valueOf('off-from'), await valueOf('off-to')], ['2027-04-17', '2027-04-17']);
    assert.match(await tt.text('dialog .check'), /since 2026/);
    await tt.fill('#off-from', '2027-04-18');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).daysOff, [{ ...national, from: '2026-04-18', to: '2026-04-18' }]);
    assert.ok(await tt.has(rowOf('own:n@2026')));
    assert.ok(await tt.has(rowOf('own:n@2027')));
  });

  test('a day off that stops repeating stays in the years it already had', async () => {
    await tt.open({ state: person({ daysOff: [national], startDate: '2026-01-01' }), tab: 'daysOff' });
    await tt.click(rowOf('own:n@2027'));
    await tt.click('#off-yearly');
    await tt.submit();
    await tt.noDialog();
    const { daysOff } = await tt.saved();
    assert.deepEqual(daysOff.map((d) => [d.name, d.from, d.to, d.yearly]).sort(), [
      ['National Day', '2026-04-17', '2026-04-17', false],
      ['National Day', '2027-04-17', '2027-04-17', false],
    ]);
  });

  test('a day off that repeats can be skipped for one year and put back, or removed from every year', async () => {
    await tt.open({ state: person({ daysOff: [{ ...national, from: '2026-12-21', to: '2026-12-21' }] }), tab: 'daysOff' });
    const before = await tt.saved();
    await tt.click(rowOf('own:n@2026'));
    assert.match(await tt.text('#skip-year'), /in 2026$/);
    await tt.click('#skip-year');
    await tt.noDialog();
    assert.deepEqual(await tt.saved(), { ...before, changes: { 'own:n@2026': null } });
    assert.equal(await tt.has(rowOf('own:n@2026')), false);
    await tt.click(`[id="back-${encodeURIComponent('own:n@2026')}"]`);
    assert.deepEqual(await tt.saved(), before);

    await tt.click(rowOf('own:n@2026'));
    assert.match(await tt.text('dialog .btn-danger-quiet'), /every year/);
    await tt.click('dialog .btn-danger-quiet');
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).daysOff, []);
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

  const sides = () => tt.run(() => Object.fromEntries([...document.querySelectorAll('.off')].map((el) => [el.querySelector('.off-name b').textContent, el.querySelector('.off-side').innerText])));

  test('a holiday you work through says so and can be put back, and isn’t in the month’s list', async () => {
    const state = person({ changes: { 'christmas@2026': { from: '2026-12-22', to: '2026-12-22' } }, marks: { '2026-12-22': 'work' } });
    await tt.open({ state, tab: 'month' });
    assert.equal(await tt.has('.legend'), false);
    await tt.toTab('daysOff');
    assert.equal((await sides()).Christmas, 'You work through it');
    await tt.click(`[id="back-${encodeURIComponent('christmas@2026')}"]`);
    await tt.until(() => document.querySelector('.off-side').innerText === '8h off');
    const saved = await tt.saved();
    assert.deepEqual([saved.marks, saved.changes], [{}, state.changes]);
  });

  test('a skipped holiday can be put back once it is past, and its day keeps the holiday’s name', async () => {
    const state = person({ changes: { 'christmas@2026': null } });
    await tt.open({ state, day: '2026-12-28', tab: 'daysOff' });
    await tt.click('#earlier-summary');
    assert.match(await tt.text('#earlier .off-removed'), /^Christmas Friday, December 25 Not taken in 2026/);
    await tt.click(`[id="back-${encodeURIComponent('christmas@2026')}"]`);
    await tt.until(() => !document.querySelector('.off-removed'));
    assert.deepEqual((await tt.saved()).changes, {});

    await tt.open({ state, day: '2026-12-28', tab: 'month' });
    await tt.click('[id="cell-2026-12-25"]');
    assert.equal(await tt.run(() => document.getElementById('day-kind-holiday').closest('label').innerText.trim()), 'Christmas');
    await tt.click('#day-kind-holiday');
    await tt.submit();
    await tt.noDialog();
    await tt.shows('.legend', /^Christmas December 25$/);
    assert.deepEqual((await tt.saved()).marks, { '2026-12-25': 'holiday' });
    await tt.toTab('daysOff');
    assert.equal(await tt.has('.off-removed'), false, 'it is taken after all');
  });

  test('a skipped vacation of your own lends no name to the day’s dialog, because the day wouldn’t get it', async () => {
    const summer = { id: 'sum', name: 'Summer', kind: 'vacation', from: '2025-12-20', to: '2025-12-22', yearly: true };
    const skipped = (kind) => person({ daysOff: [{ ...summer, kind }], changes: { 'own:sum@2026': null } });
    const kinds = () => tt.run(() => [...document.querySelectorAll('dialog [name=day-kind]')].map((el) => el.closest('label').innerText.trim()));
    await tt.open({ state: skipped('vacation'), tab: 'month' });
    await tt.click('#cell-2026-12-21');
    assert.deepEqual(await kinds(), ['A normal day', 'Holiday', 'Vacation', 'Sick day']);
    await tt.click('#day-kind-vacation');
    await tt.submit();
    await tt.noDialog();
    await tt.shows('.legend li', /^Vacation December 21$/);
    // A skipped holiday of your own does lend it, and the day keeps the name.
    await tt.open({ state: skipped('holiday'), tab: 'month' });
    await tt.click('#cell-2026-12-21');
    assert.deepEqual(await kinds(), ['A normal day', 'Summer', 'Vacation', 'Sick day']);
    await tt.click('#day-kind-holiday');
    await tt.submit();
    await tt.noDialog();
    await tt.shows('.legend li', /^Summer December 21$/);
  });

  test('skipping next year’s holiday names the year', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await tt.click(`[id="off-${encodeURIComponent('new-year@2027')}"]`);
    assert.equal(await tt.text('dialog .btn-danger-quiet'), 'Don’t take it in 2027');
    await tt.click('dialog .btn-danger-quiet');
    await tt.noDialog();
    await tt.shows('.off-removed', /Not taken in 2027/);
    assert.match(await tt.text('#toast'), /^Not taken in 2027: New Year’s Day\./);

    // Moved into December it is still next year's.
    await tt.open({ state: person({ changes: { 'new-year@2027': { from: '2026-12-31', to: '2026-12-31' } } }), tab: 'daysOff' });
    await tt.click(`[id="off-${encodeURIComponent('new-year@2027')}"]`);
    assert.equal(await tt.text('dialog .btn-danger-quiet'), 'Don’t take it in 2027');
  });

  test('a day is listed once when it was marked as something else than its holiday', async () => {
    await tt.open({ state: person({ marks: { '2026-12-25': 'vacation' } }), tab: 'month' });
    assert.equal(await tt.text('.legend'), 'Vacation December 25');
    await tt.toTab('daysOff');
    assert.deepEqual(Object.keys(await sides()), ['Vacation', 'New Year’s Day']);
  });

  test('your own days off stay in the list when another day off or work takes their place', async () => {
    const off = (id, day) => ({ id, name: id, kind: 'vacation', from: day, to: day, yearly: false });
    await tt.open({ state: person({ daysOff: [off('Rest', '2026-12-25'), off('Meeting', '2026-12-21')], marks: { '2026-12-21': 'work' } }), tab: 'daysOff' });
    const shown = await sides();
    assert.equal(shown.Rest, 'Falls on a day off');
    assert.equal(shown.Meeting, 'You work through it');
    await tt.click('[id="off-own%3AMeeting"]');
    await tt.until(() => document.querySelector('dialog[open] .btn-danger-quiet'));
  });

  test('the hours of a holiday inside a vacation are only counted once', async () => {
    const trip = { id: 'trip', name: 'Trip', kind: 'vacation', from: '2026-12-20', to: '2026-12-24', yearly: false };
    await tt.open({ state: person({ daysOff: [trip], changes: { 'christmas@2026': { from: '2026-12-22', to: '2026-12-22' } } }), tab: 'daysOff' });
    assert.deepEqual(await sides(), { Trip: '32h off', Christmas: '8h off', 'New Year’s Day': 'Falls on a day off' });
    const ill = { id: 'ill', name: 'Ill', kind: 'sick', from: '2026-12-23', to: '2026-12-23', yearly: false };
    await tt.open({ state: person({ daysOff: [trip, ill] }), tab: 'daysOff' });
    assert.deepEqual(await sides(), { Trip: '32h off', Ill: '8h off', Christmas: 'Falls on a day off', 'New Year’s Day': 'Falls on a day off' });
  });

  test('vacation booked for next year is counted in next year’s own days', async () => {
    const spring = { id: 'spring', name: 'Spring', kind: 'vacation', from: '2027-04-18', to: '2027-04-21', yearly: false };
    await tt.open({ state: person(), tab: 'daysOff' });
    assert.ok(await tt.has('#vacation-2026'));
    assert.equal(await tt.has('#vacation-2027'), false);
    await tt.open({ state: person({ daysOff: [spring] }), tab: 'daysOff' });
    assert.match(await tt.text('#vacation-2026'), /in 2026 10 of 10 days 0 taken, 0 coming up/);
    assert.match(await tt.text('#vacation-2027'), /in 2027 6 of 10 days 0 taken, 4 coming up/);
  });

  test('around New Year the page says what becomes of the vacation days that are left', async () => {
    const trip = { id: 'trip', name: 'Trip', kind: 'vacation', from: '2026-12-28', to: '2026-12-30', yearly: false };
    const state = person({ daysOff: [trip] });
    const card = async (day, who = state) => {
      await tt.open({ state: who, day, tab: 'daysOff' });
      return tt.text(`#vacation-${day.slice(0, 4)}`);
    };
    assert.match(await card('2026-12-31'), /7 of 10 days 3 taken, 0 coming up The days left aren’t added to 2027, which starts again with 10 days\.$/);
    assert.match(await card('2027-01-01'), /in 2027 10 of 10 days 0 taken, 0 coming up 2026: 3 of 10 days taken$/);
    // Last year keeps the days it had, also when there are more this year.
    const more = person({ daysOff: [trip], vacationDays: 12, earlier: { vacationDays: [{ before: '2027-01-01', value: 10 }] } });
    assert.match(await card('2027-01-01', more), /in 2027 12 of 12 days 0 taken, 0 coming up 2026: 3 of 10 days taken$/);
    assert.match(await card('2027-03-01'), /0 coming up$/);
    assert.match(await card('2027-09-30'), /0 coming up$/);
    // Nothing to say about a year before the person had TeamTime, nor about days that are all used.
    assert.match(await card('2027-01-10', person({ startDate: '2027-01-05' })), /0 coming up$/);
    assert.match(await card('2026-12-31', person({ daysOff: [trip], vacationDays: 3 })), /0 coming up$/);
  });

  test('days that are already off, or have hours, are pointed out before saving', async () => {
    const trip = { id: 'a', name: 'Trip', kind: 'vacation', from: '2026-12-20', to: '2026-12-24', yearly: false };
    await tt.open({ state: person({ daysOff: [trip] }), tab: 'daysOff' });
    await tt.click('#add-off');
    assert.equal(await tt.text('#off-clashes'), '');
    await tt.fill('#off-from', '2026-12-21');
    await tt.fill('#off-to', '2026-12-23');
    assert.match(await tt.text('#off-clashes'), /^Already off on December 21 – 23: Trip\.$/);
    // Sunday to Wednesday have hours, and Christmas on the 25th is a day off too.
    await tt.fill('#off-from', '2026-12-14');
    await tt.fill('#off-to', '2026-12-25');
    assert.match(await tt.text('#off-clashes'), /^Already off on December 20 – 25: Trip and Christmas\. You recorded hours on December 14 – 16\.$/);
    await tt.fill('#off-from', '2026-12-29');
    assert.equal(await tt.text('#off-clashes'), '');
    // It is only a note: the days can still be saved.
    await tt.fill('#off-from', '2026-12-14');
    await tt.fill('#off-to', '2026-12-16');
    await tt.submit();
    await tt.noDialog();
    assert.equal((await tt.saved()).daysOff.length, 2);

    // Days off don't clash with themselves. A holiday inside a vacation is fine, but one on days with hours may be a slip.
    await tt.click(rowOf('own:a'));
    assert.equal(await tt.text('#off-clashes'), '');
    await tt.click('dialog footer .btn:not(.btn-danger-quiet, .btn-main)');
    await tt.noDialog();
    await tt.click(rowOf('christmas@2026'));
    await tt.fill('#off-from', '2026-12-16');
    assert.equal(await tt.text('#off-clashes'), 'You recorded hours on December 16.');
  });

  test('a missing date is named', async () => {
    await tt.open({ state: person(), tab: 'daysOff' });
    await tt.click('#add-off');
    const focused = () => tt.run(() => document.activeElement.id);
    await tt.fill('#off-to', '');
    await tt.submit();
    assert.deepEqual([await problems(), await focused()], [['Choose a last day.'], 'off-to']);
    await tt.fill('#off-to', '2026-12-22');
    await tt.fill('#off-from', '');
    await tt.submit();
    assert.deepEqual([await problems(), await focused()], [['Choose a first day.'], 'off-from']);
    assert.equal(await valueOf('off-to'), '2026-12-22');
    assert.deepEqual((await tt.saved()).daysOff, []);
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

describe('in Arabic', () => {
  const arabic = (changes) => person({ lang: 'ar', ...changes });

  test('a finished month says how many days were worked, not how many workdays there were', async () => {
    const days = { '2026-11-10': [{ in: 540, out: 990 }], '2026-11-11': [{ in: 540, out: 990 }] };
    await tt.open({ state: arabic({ startDate: '2026-11-01', days }), tab: 'month' });
    await tt.click('#step-back');
    const average = await tt.text('.stat:nth-child(2)');
    assert.match(average, /^المعدل اليومي/);
    assert.match(average, /الأيام التي عملت فيها: 2$/);
  });

  test('planned hours come after the word for them, wherever they are shown', async () => {
    const { '2026-12-16': none, ...days } = person().days;
    await tt.open({ state: arabic({ days }), day: TUESDAY });
    assert.equal(await tt.text('#day-2026-12-16 .row-hours'), 'المخطط 8 س');
    // Pointing at the day's building says it too.
    assert.match(await tt.run(() => document.querySelector('#lot-2026-12-16 .tip').textContent), /^المخطط 8\sس$/);
    await tt.click('#day-2026-12-16');
    assert.equal(await tt.text('dialog header p'), 'المخطط 8 س');
    await tt.browser.press('Escape');
    await tt.noDialog();
    await tt.toTab('month');
    assert.match(await tt.text('.calendar-row:nth-child(4) .week-sum'), /المخطط \d+:\d\d$/);
  });

  test('a link with rules asks whether to use them, and says when they are in use already', async () => {
    const link = async (state) => {
      await tt.open({ state, tab: 'settings' });
      const address = await tt.run(() => document.getElementById('share-link').value);
      return address.slice(address.indexOf('#'));
    };
    await tt.open({ state: arabic(), tab: await link(arabic({ vacationDays: 15 })) });
    await tt.until(() => document.querySelector('dialog[open] .rules'));
    assert.equal(await tt.text('dialog h2'), 'هل تريد استخدام قواعد فريقك؟');
    await tt.open({ state: arabic(), tab: await link(arabic()) });
    await tt.shows('#toast', /بالفعل/);
    assert.equal(await tt.has('dialog'), false);
  });
});

describe('help', () => {
  const guide = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');

  test('the first screen says that hours stay on this computer', async () => {
    await tt.open();
    assert.equal(await tt.text('#name-note'), 'Your name and hours stay on this computer and are never sent to anyone.');
  });

  for (const lang of ['en', 'ar']) {
    test(`Settings has a link to the part of the guide in the person’s language: ${lang}`, async () => {
      await tt.open({ state: person({ lang }), tab: 'settings' });
      const link = await tt.run(() => {
        const { href, target, rel } = document.getElementById('guide');
        return { href, target, rel };
      });
      const [page, part] = link.href.split('#');
      assert.equal(page, 'https://github.com/yazan-alrefaai/TeamTime');
      assert.deepEqual([link.target, link.rel], ['_blank', 'noopener']);
      const headings = [...guide.matchAll(/^#+ (.+)$/gm)].map(([, title]) => title.toLowerCase().replaceAll(' ', '-'));
      assert.ok(headings.includes(decodeURIComponent(part)), part);
    });
  }

  test('in the first week the Week page says that reminders exist, until they are on', async () => {
    await tt.open({ state: person() });
    assert.match(await tt.text('#reminders-hint'), /Forget to start or stop/);
    await tt.click('#step-back');
    assert.equal(await tt.has('#reminders-hint'), false, 'only on this week');
    await tt.click('#step-now');
    await tt.click('#to-reminders');
    await tt.until(() => document.getElementById('app').dataset.tab === 'settings');
    assert.equal(await tt.run(() => document.activeElement.id), 'reminders-group');
    const { top, bottom } = await tt.run(() => document.getElementById('reminders').getBoundingClientRect().toJSON());
    assert.ok(top > 50 && bottom < 900, `the tick box is at ${top}`);
    await tt.click('#reminders');
    await tt.until(() => document.getElementById('reminders').checked && globalThis.test.notes.length === 1);
    await tt.toTab('week');
    assert.equal(await tt.has('#reminders-hint'), false, 'on already');
  });

  test('someone new hears about reminders for a week, also when they count from an earlier day', async () => {
    await tt.open();
    await tt.fill('#start-date', '2026-12-01');
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    assert.ok(await tt.has('#reminders-hint'), 'the first day');
    await tt.pass(6 * 1440);
    assert.ok(await tt.has('#reminders-hint'), 'the seventh day');
    await tt.pass(1440);
    assert.equal(await tt.has('#reminders-hint'), false, 'a week later');
    // Counting from another day doesn't make them new again.
    await tt.toTab('settings');
    await tt.fill('#start-date', '2026-12-23');
    await tt.toTab('week');
    assert.equal(await tt.has('#reminders-hint'), false);
  });

  test('after the first week, the Week page says nothing about reminders', async () => {
    // Saved before TeamTime kept the day someone began, so this goes by the day they count from.
    await tt.open({ state: person({ startDate: '2026-12-11' }) });
    assert.ok(await tt.has('#reminders-hint'), 'the seventh day');
    await tt.open({ state: person({ startDate: '2026-12-10' }) });
    assert.equal(await tt.has('#reminders-hint'), false, 'a week later');
  });
});

describe('settings', () => {
  const WEEK = person().plans[0].minutes;

  test('a new plan starts today, and the days already worked this week keep theirs', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.fill('#plan-0', 480);
    await tt.fill('#plan-4', 480);
    const saved = await tt.saved();
    assert.deepEqual(saved.plans, [...person().plans, { from: TODAY, minutes: [480, 510, 480, 480, 480, 0, 0] }]);
    await tt.toTab('week');
    assert.equal(await tt.text('#day-2026-12-13 .row-hours'), '5h 30m of 5h 30m');
    assert.match(await tt.text('.total'), /10m ahead of plan/);
  });

  test('new hours can start on a day that has passed, with one Undo', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    const before = await tt.saved();
    await tt.click('#plan-other-day');
    await tt.fill('#new-plan-from', TUESDAY);
    for (const day of [2, 3, 4]) await tt.fill(`#new-plan-${day}`, 240);
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).plans, [...before.plans, { from: TUESDAY, minutes: [330, 510, 240, 240, 240, 0, 0] }]);
    assert.equal(await tt.run(() => document.getElementById('plan-4').value), '240', 'the page shows the hours of today');
    await undo();
    assert.deepEqual(await tt.saved(), before);
    assert.equal(await tt.run(() => document.getElementById('plan-4').value), '600', 'the page goes back too');
  });

  test('hours for a later day are listed, stay when today’s change, and can be moved and removed', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#plan-other-day');
    await tt.fill('#new-plan-from', '2027-01-03');
    await tt.fill('#new-plan-0', 480);
    await tt.submit();
    await tt.noDialog();
    const later = { from: '2027-01-03', minutes: [480, ...WEEK.slice(1)] };
    assert.deepEqual((await tt.saved()).plans, [...person().plans, later]);
    assert.equal(await tt.run(() => document.getElementById('plan-0').value), '330');
    assert.match(await tt.text('[id="plan-from-2027-01-03"]'), /January 3, 2027.*42h 30m/);

    await tt.fill('#plan-1', 480);
    const today = { from: TODAY, minutes: [330, 480, ...WEEK.slice(2)] };
    assert.deepEqual((await tt.saved()).plans, [...person().plans, today, later]);

    await tt.click('[id="plan-from-2027-01-03"]');
    await tt.fill('#new-plan-from', '2027-01-10');
    await tt.submit();
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).plans, [...person().plans, today, { ...later, from: '2027-01-10' }]);

    await tt.click('[id="plan-from-2027-01-10"]');
    await tt.click('dialog .btn-danger-quiet');
    await tt.noDialog();
    assert.deepEqual((await tt.saved()).plans, [...person().plans, today]);
    assert.equal(await tt.has('[id^="plan-from-"]'), false);
  });

  test('new hours need a day to start on', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#plan-other-day');
    await tt.fill('#new-plan-from', '');
    await tt.submit();
    assert.deepEqual(await problems(), ['Choose the day the new hours start.']);
    assert.deepEqual((await tt.saved()).plans, person().plans);
  });

  test('Settings left open past midnight shows the plan that has begun', async () => {
    const plans = [...person().plans, { from: '2026-12-18', minutes: Array(7).fill(240) }];
    await tt.open({ state: person({ plans }), tab: 'settings', time: '23:50' });
    assert.equal(await tt.run(() => document.getElementById('plan-0').value), '330');
    await tt.pass(20);
    assert.equal(await tt.run(() => document.getElementById('plan-0').value), '240');
  });

  test('changed free hours leave the months before as they were', async () => {
    const plans = [{ from: '2026-11-29', minutes: [330, 510, 480, 480, 600, 0, 0] }];
    const state = person({ startDate: '2026-11-30', plans, days: { '2026-11-30': [{ in: 540, out: 840 }] } });
    await tt.open({ state, tab: 'settings' });
    await tt.fill('#free-hours', 0);
    assert.equal((await tt.saved()).freeMinutes, 0);
    await tt.toTab('month');
    assert.doesNotMatch(await tt.text('.stats'), /free hours/i);
    await tt.click('#step-back');
    assert.match(await tt.text('.stats'), /Plan met, 3h 30m of 4h free hours used/);
  });

  test('a festival of more than ten days keeps its length, also when ticked again', async () => {
    await tt.open({ state: person({ festivals: { 'eid-al-adha': 12 } }), tab: 'settings' });
    assert.equal(await tt.run(() => document.getElementById('days-eid-al-adha').selectedOptions[0].textContent), '12 days');
    await tt.click('#festival-eid-al-adha');
    assert.deepEqual((await tt.saved()).festivals, {});
    await tt.click('#festival-eid-al-adha');
    assert.deepEqual((await tt.saved()).festivals, { 'eid-al-adha': 12 });
  });

  test('a day that can’t be counted from is explained beside the field', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    const error = () => tt.text('#start-date-error');
    for (const day of ['2027-01-15', '']) {
      await tt.fill('#start-date', day);
      assert.equal(await error(), 'Choose today or an earlier day. You’re still counting since December 13.', day);
      assert.equal(await tt.run(() => document.getElementById('start-date').getAttribute('aria-invalid')), 'true');
      assert.equal((await tt.saved()).startDate, '2026-12-13');
      await tt.fill('#start-date', '2026-12-13');
      assert.equal(await error(), '');
    }
    await tt.fill('#start-date', '2026-01-05');
    assert.equal((await tt.saved()).startDate, '2026-01-05');
    assert.equal(await tt.run(() => document.getElementById('start-date').hasAttribute('aria-invalid')), false);
  });

  test('a start date typed on the keyboard is saved once it is whole, not on the way there', async () => {
    const box = () => tt.run(() => document.getElementById('start-date').value);
    /** Type a date whose day and month are the same, so their order on this computer makes no difference. */
    const typeDate = async (digits) => {
      await tt.run(() => { document.getElementById('start-date').blur(); document.getElementById('start-date').focus(); });
      for (const digit of digits) {
        await tt.browser.press(digit);
        assert.equal((await tt.saved()).startDate, '2026-12-13', `after ${digit} of ${digits}`);
      }
      assert.equal(await tt.text('#start-date-error'), '', 'nobody is told off while they type');
    };
    for (const [lang, late, early] of [
      ['en', 'Choose today or an earlier day. You’re still counting since December 13.', 'Check the year. You’re still counting since December 13.'],
      ['ar', 'اختر اليوم أو يومًا سابقًا. ما زال العدّ منذ 13 كانون الأول.', 'تأكّد من السنة. ما زال العدّ منذ 13 كانون الأول.'],
    ]) {
      await tt.open({ state: person({ lang }), tab: 'settings' });
      for (const [digits, day, error] of [['01012027', '2027-01-01', late], ['01010202', '0202-01-01', early]]) {
        await typeDate(digits);
        assert.equal(await box(), day);
        await tt.click('#view-title');
        assert.equal(await tt.text('#start-date-error'), error);
        assert.equal(await box(), day, 'it stays as typed');
        assert.equal((await tt.saved()).startDate, '2026-12-13');
      }
      await typeDate('05052026');
      await tt.click('#view-title');
      assert.equal((await tt.saved()).startDate, '2026-05-05');
      assert.equal(await tt.text('#start-date-error'), '');
    }

    // Enter saves too, and so does going to another page.
    await tt.open({ state: person(), tab: 'settings' });
    await typeDate('05052026');
    await tt.browser.press('Enter');
    assert.equal((await tt.saved()).startDate, '2026-05-05');
    await tt.open({ state: person(), tab: 'settings' });
    await typeDate('05052026');
    await tt.toTab('week');
    assert.equal((await tt.saved()).startDate, '2026-05-05');
    await tt.open({ state: person(), tab: 'week' });
    await tt.toTab('settings');
    await typeDate('05052026');
    await tt.run(() => history.back());
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    assert.equal((await tt.saved()).startDate, '2026-05-05');
    assert.equal(await tt.run(() => document.querySelectorAll('main > section').length), 1);
  });

  test('a refused start date keeps its explanation when another window changes something', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.fill('#start-date', '2027-01-15');
    await tt.run(() => {
      const state = JSON.parse(localStorage.getItem('teamtime:data'));
      localStorage.setItem('teamtime:data', JSON.stringify({ ...state, name: 'Changed elsewhere', startDate: '2026-12-01' }));
      dispatchEvent(new StorageEvent('storage', { key: 'teamtime:data' }));
    });
    assert.equal(await tt.run(() => document.getElementById('name').value), 'Changed elsewhere');
    assert.equal(await tt.run(() => document.getElementById('start-date').value), '2027-01-15');
    assert.equal(await tt.text('#start-date-error'), 'Choose today or an earlier day. You’re still counting since December 1.');
    await tt.run(() => document.getElementById('start-date').blur());
    assert.equal((await tt.saved()).startDate, '2026-12-01');
  });

  test('after erasing everything, a new start opens the week', async () => {
    await tt.open({ state: person() });
    await tt.click('#step-back');
    await tt.toTab('settings');
    await tt.click('#erase');
    await tt.submit();
    await tt.until(() => document.getElementById('app').dataset.tab === 'setup');
    assert.equal(await tt.run(() => location.hash), '');
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab !== 'setup');
    assert.equal(await tt.run(() => document.getElementById('app').dataset.tab), 'week');
    assert.equal(await tt.text('#view-title'), 'December 13 – 19');
  });

  test('a backup can be saved from the question about erasing', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#erase');
    await tt.click('dialog footer button:first-child');
    await tt.until(() => globalThis.test.files.length === 1);
    assert.equal(await tt.run(() => globalThis.test.files[0].name), `TeamTime-backup-${TODAY}.json`);
    await tt.noDialog();
    assert.ok((await tt.saved()).lastBackup, 'nothing is erased');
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
    assert.equal(await tt.text('#toast'), 'Backup saved: \u2066TeamTime-backup-2026-12-17.json\u2069');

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

  test('the link has the rules as they are now, also after changing them on the same page', async () => {
    await tt.open({ state: person(), tab: 'settings' });
    await tt.fill('#plan-0', 480);
    await tt.fill('#vacation-days', 15);
    await tt.fill('#free-hours', 0);
    await tt.click('#festival-eid-al-fitr');
    const read = (address) => JSON.parse(Buffer.from(address.split('#rules=')[1], 'base64url').toString());
    const shown = read(await tt.run(() => document.getElementById('share-link').value));
    await tt.click('#copy-link');
    for (const rules of [shown, read(await tt.run(() => globalThis.test.copied))]) {
      assert.deepEqual([rules.hoursPerDay.sunday, rules.vacationDaysPerYear, rules.freeHoursPerMonth, rules.festivals['eid-al-fitr']], [8, 15, 0, 3]);
    }
  });

  test('the page says which holidays go along, and a very long one arrives whole', async () => {
    const holiday = (id, name, from, to) => ({ id, name, kind: 'holiday', from, to, yearly: false });
    const daysOff = [
      holiday('a', 'Summer closing', '2027-07-01', '2027-08-04'),
      holiday('b', 'Office move', '2027-02-01', '2027-02-01'),
      { ...holiday('c', 'Private trip', '2027-03-01', '2027-03-02'), kind: 'vacation' },
    ];
    await tt.open({ state: person({ daysOff }), tab: 'settings' });
    assert.match(await tt.text('#share-holidays'), /Summer closing and Office move\.$/);
    await tt.click('#copy-link');
    const copied = await tt.run(() => globalThis.test.copied);

    await tt.open({ tab: copied.slice(copied.indexOf('#')) });
    assert.match(await tt.text('#from-link'), /: Summer closing and Office move\.$/);
    await tt.click('#begin');
    await tt.until(() => document.getElementById('app').dataset.tab === 'week');
    const summer = (await tt.saved()).daysOff.filter((d) => d.name === 'Summer closing').map((d) => [d.from, d.to]);
    assert.deepEqual([summer[0][0], summer.at(-1)[1]], ['2027-07-01', '2027-08-04']);

    await tt.open({ state: person(), tab: 'settings' });
    assert.equal(await tt.has('#share-holidays'), false);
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

  test('a day off made half in the other one closes the dialog here too', async () => {
    await tt.open({ state: person({ marks: { [TODAY]: 'sick' } }) });
    await tt.click(`#day-${TODAY}`);
    await elsewhere({ halfDays: [TODAY] });
    await tt.noDialog();
    await tt.shows('#toast', /changed in another window/);
    assert.deepEqual((await tt.saved()).halfDays, [TODAY]);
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

  /** The texts in column A of the exported sheet below the table. The archive isn't compressed. */
  const summary = async () => {
    await tt.run(() => { globalThis.test.files.length = 0; });
    await tt.click('#export');
    await tt.until(() => globalThis.test.files.length === 1);
    const sheet = await tt.run(() => globalThis.test.files[0].text());
    const texts = [...sheet.matchAll(/<c r="A\d+"[^>]*><is><t>(.*?)<\/t>/g)].map(([, text]) => text.replace(/\s/g, ' '));
    return texts.slice(texts.findIndex((text) => /^(Total|المجموع)$/.test(text)) + 1);
  };

  test('the Excel file says whose month it is and how it stands, the same as the page', async () => {
    const state = person({ marks: { '2026-12-21': 'sick' } });
    await tt.open({ state, tab: 'month' });
    assert.match(await tt.text('main'), /10m ahead of plan.*Days off took 8h 30m off this month/);
    assert.deepEqual(await summary(), [
      'Sami, December 2026', '10m ahead of plan', 'Free hours: 0h used, 4h left of 4h', 'Days off took 8h 30m off this month.',
    ]);

    await tt.open({ state: person({ days: { '2026-12-13': [{ in: 540, out: 870 }] }, name: '' }), tab: 'month', day: '2026-12-15' });
    assert.deepEqual((await summary()).slice(0, 3), ['December 2026', '4h 30m behind plan, after 4h of free hours', 'Free hours: 4h used, 0h left of 4h']);

    // A month that hasn't begun has nothing to compare yet, and one without a plan never does.
    await tt.click('#step-on');
    assert.deepEqual((await summary())[1], 'Free hours: 0h used, 4h left of 4h');
    await tt.open({ state: person({ plans: [{ from: '2026-12-13', minutes: Array(7).fill(0) }] }), tab: 'month' });
    assert.deepEqual(await summary(), ['Sami, December 2026']);
  });

  test('saving a file says so, with its name', async () => {
    await tt.open({ state: person({ lang: 'ar', name: 'سامي' }), tab: 'month' });
    await tt.click('#switch'); // Its message is on the screen when the file is saved.
    await tt.click('#export');
    await tt.shows('#toast', /TeamTime-سامي-2026-12\.xlsx/);
    assert.equal(await tt.has('#undo'), false);
    await tt.open({ state: person(), tab: 'settings' });
    await tt.click('#save-backup');
    await tt.shows('#toast', /Backup saved: .*TeamTime-backup-2026-12-17\.json/);
  });

  test('a file that was not shared is not called saved', async () => {
    await tt.open({ state: person(), tab: 'month', size: [390, 844], phone: true });
    await tt.run(() => {
      globalThis.asked = 0;
      navigator.canShare = () => true;
      navigator.share = async () => {
        globalThis.asked += 1;
        throw new DOMException('', 'AbortError');
      };
    });
    await tt.click('#export');
    await tt.until(() => globalThis.asked === 1);
    assert.equal(await tt.text('#toast'), '');
  });

  test('the arrows move between weeks, and the button comes back', async () => {
    await tt.open({ state: person() });
    const title = await tt.text('#view-title');
    await tt.click('#step-back');
    assert.notEqual(await tt.text('#view-title'), title);
    await tt.click('#step-now');
    assert.equal(await tt.text('#view-title'), title);
  });

  test('Settings shows what another window changed, and keeps half-typed text', async () => {
    const changeThere = () => tt.run(() => {
      const state = JSON.parse(localStorage.getItem('teamtime:data'));
      Object.assign(state, { name: 'Changed elsewhere', vacationDays: 20, startDate: '2026-12-01', festivals: {} });
      state.plans.at(-1).minutes = Array(7).fill(480);
      localStorage.setItem('teamtime:data', JSON.stringify(state));
      dispatchEvent(new StorageEvent('storage', { key: 'teamtime:data' }));
    });
    const shown = () => tt.run(() => ['name', 'vacation-days', 'plan-0', 'start-date'].map((id) => document.getElementById(id).value));

    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => document.getElementById('vacation-days').focus());
    await changeThere();
    assert.deepEqual(await shown(), ['Changed elsewhere', '20', '480', '2026-12-01']);
    assert.equal(await tt.run(() => document.activeElement.id), 'vacation-days');

    await tt.open({ state: person(), tab: 'settings' });
    await tt.run(() => { document.getElementById('name').focus(); });
    await tt.browser.type('Lin');
    await changeThere();
    await tt.browser.type('a');
    assert.deepEqual(await shown(), ['LinaSami', '20', '480', '2026-12-01']);
    assert.equal(await tt.run(() => document.getElementById('festival-christmas').checked), false);
    const parts = await tt.run(() => [...document.querySelectorAll('.settings .group h3')].map((el) => el.textContent));
    assert.equal(new Set(parts).size, parts.length, 'every part is there once');
    // The other window's hours stay when only one day is changed here.
    await tt.fill('#plan-1', 240);
    const saved = await tt.saved();
    assert.deepEqual([saved.name, saved.plans.at(-1).minutes], ['LinaSami', [480, 240, 480, 480, 480, 480, 480]]);
  });

  test('the week and the month come back to today: with another page, a click on the same tab, and the next day', async () => {
    await tt.open({ state: person() });
    const shows = async (id, title) => {
      assert.equal(await tt.text('#view-title'), title);
      assert.equal(await tt.has('#step-now'), false, id);
    };
    await tt.click('#step-back');
    await tt.toTab('month');
    await tt.click('#step-on');
    assert.equal(await tt.text('#view-title'), 'January 2027');
    await tt.toTab('week');
    await shows('week', 'December 13 – 19');
    await tt.toTab('month');
    await shows('month', 'December 2026');

    await tt.click('#step-back');
    await tt.click('#tab-month');
    await shows('the same tab', 'December 2026');

    // Someone who stays on the page keeps the week they chose, until the day is over.
    await tt.toTab('week');
    await tt.click('#step-back');
    await tt.pass(60);
    assert.equal(await tt.text('#view-title'), 'December 6 – 12');
    await tt.pass(24 * 60);
    await shows('the next day', 'December 13 – 19');
  });

  test('without planned hours, the week and the month only show the hours', async () => {
    const plans = [{ from: '2026-12-13', minutes: Array(7).fill(0) }];
    await tt.open({ state: person({ plans }), tab: 'month' });
    const page = () => tt.text('main');
    assert.match(await page(), /Worked 30h 10m/);
    assert.doesNotMatch(await page(), /plan\b|of 0|Still to work|Free hours/);
    await tt.toTab('week');
    assert.match(await tt.text('.total'), /30h 10m/);
    assert.doesNotMatch(await tt.text('.total'), /plan\b|of 0/);

    // Nor does the panel with the clock, which phones only show in full on the Week page.
    for (const [lang, sums] of [['en', 'This week 30h 10m This month 30h 10m'], ['ar', 'هذا الأسبوع 30 س 10 د هذا الشهر 30 س 10 د']]) {
      for (const [tab, size] of [['month', [1440, 900]], ['week', [1440, 900]], ['week', [390, 844]]]) {
        await tt.open({ state: person({ lang, plans }), tab, size });
        assert.equal(await tt.text('.sums'), sums, `${tab}, ${size}`);
      }
    }

    // A month from before the start has no plan either.
    await tt.open({ state: person(), tab: 'month' });
    assert.match(await tt.text('.sums'), /^This week 30h 10m of 40h .* plan This month 30h 10m of \d+h .* plan/);
    assert.match(await page(), /Still to work .* Free hours left/);
    await tt.click('#step-back');
    assert.doesNotMatch(await page(), /plan\b|of 0|Free hours/);
  });

  test('hours worked in a week that is all days off are still ahead of the plan', async () => {
    const daysOff = [{ id: 'a', name: 'Trip', kind: 'vacation', from: '2026-12-13', to: '2026-12-19', yearly: false }];
    await tt.open({ state: person({ daysOff }) });
    assert.match(await tt.text('.total'), /30h 10m ahead of plan/);
    assert.match(await tt.text('.sums'), /^This week 30h 10m 30h 10m ahead of plan This month/);
  });

  test('more hours than fit in the days left get a hint about days off, not a number of hours a day', async () => {
    const left = async () => (await tt.text('.stats .stat:nth-child(2)'));
    await tt.open({ state: person(), tab: 'month' });
    assert.match(await left(), /workdays left, about \d+h/);
    await tt.open({ state: person(), tab: 'month', day: '2026-12-28' });
    assert.match(await left(), /^Still to work 89h 50m 4 workdays left/);
    assert.doesNotMatch(await left(), /a day$|about/);
    assert.match(await left(), /day off/);
  });

  test('someone in the Gulf or Egypt sees the month names used there', async () => {
    const inMonth = async (languages) => {
      await tt.open({ state: person({ lang: 'ar' }), tab: 'month', storage: { 'test:languages': JSON.stringify(languages) } });
      return tt.text('#view-title');
    };
    assert.equal(await inMonth(['en-US', 'ar-EG']), 'ديسمبر 2026');
    assert.equal(await inMonth(['ar']), 'كانون الأول 2026');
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
