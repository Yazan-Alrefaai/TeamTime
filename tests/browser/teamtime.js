// TeamTime in a real browser, on its own small server, with sample people and the things a person does in it.

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { after, afterEach, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fileServer } from '../../scripts/serve.mjs';
import { openBrowser, until } from './driver.js';

const BASE = '/TeamTime/';
const IN_PAGE = readFileSync(new URL('in-page.js', import.meta.url), 'utf8');

/** The tests' today: a Thursday, with the week's first four workdays behind it. */
export const TODAY = '2026-12-17';
const DESKTOP = [1440, 900];

/** The team's settings in the tests, so a team that changes app/team.json doesn't have to change the tests. */
export const TEAM = {
  weekStartsOn: 'sunday',
  hoursPerDay: { sunday: 10, monday: 7, tuesday: 6, wednesday: 6, thursday: 6, friday: 0, saturday: 5 },
  vacationDaysPerYear: 10,
  freeHoursPerMonth: 4,
  festivals: { 'new-year': 1, 'eid-al-fitr': 3, 'labour-day': 1, 'eid-al-adha': 4, christmas: 1 },
  holidays: [],
};
const ALWAYS = { 'team.json': JSON.stringify(TEAM), 'blank.html': '<!doctype html><title>Blank</title>' };

const entry = (from, to) => ({ in: from, out: to });

/**
 * Someone who started this week and works 40 hours from Sunday to Thursday. Monday was 30 minutes over the
 * plan, Tuesday 20 minutes under. `changes` replace whole fields.
 */
export const person = (changes = {}) => ({
  version: 1,
  name: 'Sami',
  lang: 'en',
  weekStart: 0,
  startDate: '2026-12-13',
  plans: [{ from: '2026-12-13', minutes: [330, 510, 480, 480, 600, 0, 0] }],
  days: {
    '2026-12-13': [entry(540, 870)],
    '2026-12-14': [entry(540, 1080)],
    '2026-12-15': [entry(545, 780), entry(825, 1050)],
    '2026-12-16': [entry(540, 1020)],
  },
  active: null,
  marks: {},
  daysOff: [],
  festivals: { christmas: 1, 'new-year': 1 },
  vacationDays: 10,
  freeMinutes: 240,
  changes: {},
  lastBackup: null,
  ...changes,
});

/** Start a server and a browser, and return the things a person can do in TeamTime. `root` is the app's folder. */
export async function openTeamTime({ root = 'app' } = {}) {
  let server;
  /** `files` replaces the contents of some files. A promise makes the server wait for them. */
  const startServer = async (folder, files = {}, port = 0) => {
    server = fileServer(folder, BASE, (name, body) => files[name] ?? ALWAYS[name] ?? body);
    await new Promise((done) => { server.listen(port, 'localhost', done); });
    return server.address().port;
  };
  const stopServer = () => new Promise((done) => {
    server.close(done);
    server.closeAllConnections();
  });
  const port = await startServer(root);
  const base = `http://localhost:${port}${BASE}`;
  const browser = await openBrowser().catch(async (error) => {
    await stopServer();
    throw error;
  });
  await browser.beforePages(IN_PAGE);
  const waitFor = (fn, ...args) => until(() => browser.evaluate(fn, ...args), String(fn).slice(0, 160));

  const tt = {
    browser,
    base,
    run: (fn, ...args) => browser.evaluate(fn, ...args),
    until: waitFor,

    /** Open the app with someone's saved data, or with none, at a time of day. Every time in the same window. */
    async open({ state = null, day = TODAY, time = '10:00', tab = 'week', storage = {}, size = DESKTOP, phone = false, ...settings } = {}) {
      await browser.size(size, { phone });
      await browser.settings(settings);
      await browser.go(`${base}blank.html`);
      await tt.run((saved, at, clock, more) => {
        localStorage.clear();
        sessionStorage.clear();
        globalThis.test.setTime(at, clock);
        if (saved) {
          const { active } = saved;
          if (active) {
            const [y, m, d] = active.day.split('-').map(Number);
            active.since ??= new Date(y, m - 1, d, 0, active.in).getTime();
          }
          localStorage.setItem('teamtime:data', JSON.stringify(saved));
        }
        localStorage.setItem('teamtime:install-dismissed', '1');
        for (const [key, value] of Object.entries(more)) localStorage.setItem(key, value);
      }, state, day, time, storage);
      await browser.go(`${base}${tab.startsWith('#') ? tab : state ? `#${tab}` : ''}`);
      await tt.ready();
    },
    ready: () => waitFor(() => {
      if (!document.querySelector('#app[data-tab]')) return false;
      // The browser only asks for a font once it lays out a text that needs it. Texts move when the font arrives.
      document.body.getBoundingClientRect();
      return document.fonts.status === 'loaded';
    }),
    /** Reload the page. The time and the saved data stay. */
    async reload() {
      await tt.run(() => {
        globalThis.old = true;
        location.reload();
      });
      await waitFor(() => !globalThis.old && document.readyState === 'complete');
      await tt.ready();
    },

    saved: () => tt.run(() => JSON.parse(localStorage.getItem('teamtime:data'))),
    pass: (minutes) => tt.run((n) => globalThis.test.pass(n), minutes),
    click: (selector, options) => browser.click(selector, options),
    /** Give a field or a list a value, as if the person had chosen it. */
    fill: (selector, value) => tt.run((where, to) => {
      const el = document.querySelector(where);
      if (!el) throw new Error(`${where} is not on the page`);
      el.focus();
      el.value = to;
      if (el.value !== String(to)) throw new Error(`${where} can't be ${to}`);
      for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
    }, selector, value),
    /** The visible text of the first match, in one line, or null. */
    text: (selector) => tt.run((where) => document.querySelector(where)?.innerText.replace(/\s+/g, ' ').trim() ?? null, selector),
    /** Wait until the first match shows a text that fits `pattern`. */
    shows: (selector, pattern) => until(async () => pattern.test(await tt.text(selector)), `${selector} to show ${pattern}`),
    has: (selector) => tt.run((where) => Boolean(document.querySelector(where)), selector),
    async toTab(tab) {
      await browser.click(`#tab-${tab}`);
      await waitFor((id) => document.getElementById('app').dataset.tab === id, tab);
    },
    /** Press the main button of the dialog on screen. */
    submit: () => browser.click('dialog[open] button[type=submit]'),
    noDialog: () => waitFor(() => !document.querySelector('dialog')),
    /** Cut the connection: from now on the address doesn't answer. */
    offline: stopServer,
    /** Connect again. The address now has the files in `folder`, with the contents of some replaced by `files`. */
    online: (folder, files) => startServer(folder, files, port),
    errors: () => tt.run(() => globalThis.test.errors),
    async close() {
      await browser.close();
      await stopServer();
    },
  };
  return tt;
}

/** After a test: keep a picture of the page if it failed. Otherwise it still fails if the page reported an error. */
export async function finish(tt, { passed, fullName }) {
  if (passed) assert.deepEqual(await tt.errors(), [], 'errors on the page');
  else {
    const folder = fileURLToPath(new URL('failed/', import.meta.url));
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${folder}${fullName.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 150)}.png`, await tt.browser.picture());
  }
}

/** One TeamTime for all the tests in a file. */
export function teamTime(options) {
  const tt = {};
  before(async () => { Object.assign(tt, await openTeamTime(options)); });
  after(() => tt.close?.());
  afterEach((t) => finish(tt, t));
  return tt;
}
