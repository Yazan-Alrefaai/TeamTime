// The built app, as people get it: saved on the computer at the first visit, working without a connection, and
// updated only when the person says so. Each test starts like a new colleague, with an empty browser.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { finish, openTeamTime, person, TEAM } from './teamtime.js';

const work = mkdtempSync(join(tmpdir(), 'teamtime-builds-'));
after(() => rmSync(work, { recursive: true, force: true }));

/** Build the app in a folder of its own, after `change` has changed something in it. */
function build(name, change = () => {}) {
  const folder = join(work, name);
  cpSync('app', join(folder, 'app'), { recursive: true });
  change(join(folder, 'app'));
  const said = execFileSync(process.execPath, [join(process.cwd(), 'scripts/build.mjs')], { cwd: folder, encoding: 'utf8' });
  return { folder: join(folder, 'dist'), version: /version (\w+)/.exec(said)[1] };
}
const now = build('now');
const next = build('next', (app) => appendFileSync(join(app, 'css/style.css'), '\n.view { --changed: 1; }\n'));

const atWork = () => person({ active: { day: '2026-12-17', in: 540 } });

/** The first visit, until the app is saved on the computer. */
async function visit(t, { build: { folder } = now, ...options } = {}) {
  const tt = await openTeamTime({ root: folder });
  t.after(() => finish(tt, t).finally(tt.close));
  await tt.open({ state: atWork(), time: '10:42', ...options });
  await tt.until(() => navigator.serviceWorker.controller?.state === 'activated');
  return tt;
}

const version = (tt) => tt.run(() => document.querySelector('meta[name=version]').content);
const offer = (tt) => tt.run(() => /new version/i.test(document.getElementById('toast').textContent));
/** Leave the window and come back to it, which is when the app looks for a new version. */
const comeBack = (tt) => tt.run(() => { document.dispatchEvent(new Event('visibilitychange')); });
const workers = (tt) => tt.run(async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  return { waiting: Boolean(registration.waiting), installing: Boolean(registration.installing) };
});

describe('without a connection', () => {
  test('the app opens, and everything in it works', async (t) => {
    const tt = await visit(t);
    await tt.offline();
    await tt.reload();

    assert.match(await tt.text('.state'), /^At work since 9:00/);
    await tt.click('#switch');
    assert.deepEqual((await tt.saved()).days['2026-12-17'], [{ in: 540, out: 642 }]);

    for (const tab of ['month', 'daysOff', 'settings', 'week']) {
      await tt.toTab(tab);
      assert.ok(await tt.text('h1'));
    }
    // The letters of both languages, in all three weights, come from the saved copy too.
    const faces = () => tt.run(async () => (await Promise.all([400, 600, 700].map((weight) => document.fonts.load(`${weight} 16px "IBM Plex Sans Arabic"`, 'aع')))).flat().map((face) => face.status));
    assert.deepEqual(await faces(), Array(6).fill('loaded'));

    await tt.toTab('month');
    await tt.click('#export');
    assert.equal(await tt.run(() => globalThis.test.files.length), 1);
    await tt.toTab('settings');
    await tt.click('#save-backup');
    assert.equal(await tt.run(() => globalThis.test.files.length), 2);
  });

  test('what a person does is still there the next time', async (t) => {
    const tt = await visit(t, { state: null });
    await tt.offline();
    await tt.reload();
    await tt.click('#begin');
    await tt.until(() => document.getElementById('switch'));
    await tt.click('#switch');
    await tt.reload();
    assert.match(await tt.text('.state'), /^At work/);
  });
});

describe('a new version', () => {
  test('it is offered, waits until the person says so, and keeps their hours', async (t) => {
    const tt = await visit(t);
    const before = await tt.saved();
    await tt.offline();
    await tt.online(next.folder);
    assert.equal(await offer(tt), false);
    await comeBack(tt);
    await tt.until(() => /new version/i.test(document.getElementById('toast').textContent));
    assert.equal(await version(tt), now.version);

    // Reloading isn't saying so.
    await tt.reload();
    assert.equal(await version(tt), now.version);
    await tt.until(() => /new version/i.test(document.getElementById('toast').textContent));

    await tt.click('#toast button');
    await tt.until((wanted) => document.querySelector('meta[name=version]')?.content === wanted, next.version);
    await tt.ready();
    assert.equal(await tt.run(() => getComputedStyle(document.querySelector('.view')).getPropertyValue('--changed')), '1');
    assert.deepEqual(await tt.saved(), before);
    assert.equal(await offer(tt), false);
    // Only the new copy stays on the computer, and it works by itself too.
    await tt.until(async (name) => (await caches.keys()).join() === name, `teamtime-${next.version}`);
    await tt.offline();
    await tt.reload();
    assert.equal(await version(tt), next.version);
  });

  test('Reload also works after another window has already switched to it', async (t) => {
    const tt = await visit(t);
    await tt.offline();
    await tt.online(next.folder);
    await comeBack(tt);
    await tt.until(() => /new version/i.test(document.getElementById('toast').textContent));
    // What the Reload button in the other window does.
    await tt.run(async () => {
      const switched = new Promise((done) => { navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }); });
      (await navigator.serviceWorker.getRegistration()).waiting.postMessage('activate');
      await switched;
    });
    assert.equal(await version(tt), now.version, 'nothing reloads under someone’s hands');
    // Another message takes its place, and it comes back.
    await tt.click('#switch');
    assert.equal(await offer(tt), false);
    await comeBack(tt);
    assert.equal(await offer(tt), true);
    await tt.click('#toast button');
    await tt.until((wanted) => document.querySelector('meta[name=version]')?.content === wanted, next.version);
    await tt.ready();
    assert.equal(await offer(tt), false);
  });

  test('the first visit offers no new version', async (t) => {
    const tt = await visit(t);
    assert.equal(await offer(tt), false);
    await comeBack(tt);
    assert.equal(await offer(tt), false);
  });

  test('a server that is halfway through an update changes nothing', async (t) => {
    const tt = await visit(t);
    await tt.offline();
    // Everything is new except one file.
    await tt.online(next.folder, { 'css/style.css': readFileSync(join(now.folder, 'css/style.css')) });
    const failed = tt.run(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration.update().then(
        (r) => new Promise((done) => {
          const worker = r.installing;
          if (!worker) done('nothing new');
          else worker.addEventListener('statechange', () => done(worker.state));
        }),
        () => 'refused',
      );
    });
    assert.equal(await failed, 'redundant');
    assert.deepEqual(await workers(tt), { waiting: false, installing: false });
    assert.equal(await offer(tt), false);
    await tt.reload();
    assert.equal(await version(tt), now.version);

    // Once the server is done, the update arrives as usual.
    await tt.offline();
    await tt.online(next.folder);
    await comeBack(tt);
    await tt.until(() => /new version/i.test(document.getElementById('toast').textContent));
  });

  test('what other projects on the same address saved is left alone', async (t) => {
    const tt = await visit(t);
    await tt.run(async () => {
      await caches.open('another-project');
      localStorage.setItem('another-project', 'kept');
    });
    await tt.offline();
    await tt.online(next.folder);
    await comeBack(tt);
    await tt.until(() => /new version/i.test(document.getElementById('toast').textContent));
    await tt.click('#toast button');
    await tt.until(async (name) => (await caches.keys()).sort().join() === `another-project,${name}`, `teamtime-${next.version}`);
    assert.equal(await tt.run(() => localStorage.getItem('another-project')), 'kept');
  });
});

describe('the team’s settings', () => {
  const withMove = JSON.stringify({ ...TEAM, holidays: [{ name: 'Office move', from: '2026-12-18', to: '2026-12-18' }] });

  test('a new holiday arrives without a new version, and is remembered without a connection', async (t) => {
    const tt = await visit(t);
    assert.equal(await tt.run(() => document.querySelector('#app').innerText.includes('Office move')), false);
    await tt.offline();
    await tt.online(now.folder, { 'team.json': withMove });
    await comeBack(tt);
    await tt.until(() => document.querySelector('.view').innerText.includes('Office move'));
    await tt.offline();
    await tt.reload();
    assert.ok(await tt.run(() => document.querySelector('.view').innerText.includes('Office move')));
  });

  test('a mistake in the file keeps the last good settings', async (t) => {
    const tt = await visit(t);
    await tt.offline();
    await tt.online(now.folder, { 'team.json': withMove });
    await comeBack(tt);
    await tt.until(() => document.querySelector('.view').innerText.includes('Office move'));
    await tt.offline();
    await tt.online(now.folder, { 'team.json': '{ "holidays": [' });
    await tt.reload();
    assert.ok(await tt.run(() => document.querySelector('.view').innerText.includes('Office move')));
  });
});

describe('on the computer', () => {
  test('it can be installed as an app', async (t) => {
    const tt = await visit(t);
    assert.deepEqual(await tt.browser.installProblems(), []);
  });

  test('it talks to no other address', async (t) => {
    const tt = await visit(t);
    for (const tab of ['month', 'daysOff', 'settings']) await tt.toTab(tab);
    const asked = await tt.run(() => performance.getEntriesByType('resource').map((e) => e.name));
    assert.ok(asked.length > 10);
    assert.deepEqual(asked.filter((address) => !address.startsWith(tt.base)), []);
  });
});
