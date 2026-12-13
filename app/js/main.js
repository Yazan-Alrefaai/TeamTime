// Starts the app and connects the saved data to the screens.

import { dayOf, minuteOf } from './dates.js';
import { createClock } from './clock.js';
import { openDay, openDayOff, openForgotten } from './dialogs.js';
import { finish, looksForgotten, planOn } from './hours.js';
import { setupScreen } from './setup.js';
import { createStore, fillNewRules, fromBackup, newState, toBackup } from './store.js';
import { DEFAULT_TEAM, readTeam } from './team.js';
import { h, hideToast, icon, openDialog, pickFile, saveFile, toast } from './ui.js';
import { daysOffView, monthView, settingsView, weekView } from './views.js';
import { countDays, dayOffName, duration, fullDay, setLanguage, t, timeOfDay, weekdayName } from './words.js';
import { monthWorkbook } from './xlsx.js';

const TEAM_KEY = 'teamtime:team';
const DISMISSED_KEY = 'teamtime:install-dismissed';
const SEEN_KEY = 'teamtime:seen';
const VIEWS = { week: weekView, month: monthView, daysOff: daysOffView, settings: settingsView };
const root = document.getElementById('app');
const version = document.querySelector('meta[name=version]').content;

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

// Safari has no install button, only a menu item, and the installed copy starts with empty storage.
const userAgent = navigator.userAgent;
const safari = /Safari\//.test(userAgent) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Firefox|OPR|Android/.test(userAgent);
const touchApple = /iPhone|iPad|iPod/.test(userAgent) || navigator.maxTouchPoints > 1;

function openStorage() {
  try {
    const storage = window.localStorage;
    storage.setItem('teamtime:check', '1');
    storage.removeItem('teamtime:check');
    return storage;
  } catch {
    return null;
  }
}

function applyLanguage(lang) {
  setLanguage(lang, navigator.language);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
const deviceLanguage = () => (navigator.language.startsWith('ar') ? 'ar' : 'en');

function run(storage) {
  const store = createStore(storage);
  let clock;
  let view;
  let tabs;
  let draft = null;
  let shownMinute = 0;
  let lastToggle = 0;
  let snoozed = false;

  /** Run something that saves. Returns false, with a message on screen, if the browser couldn't store it. */
  function saving(action) {
    hideToast();
    try {
      action();
      return true;
    } catch (error) {
      console.error(error);
      toast(t('saveFailed'));
      return false;
    }
  }

  const app = {
    get state() { return store.state; },
    team: DEFAULT_TEAM,
    now: Date.now(),
    version,
    tab: 'week',
    weekDay: null, // null follows today
    monthDay: null,
    installPrompt: null,

    update: (change) => saving(() => store.update(change)),
    go(change) {
      Object.assign(app, change);
      render();
    },
    openDay: (day) => openDay(app, day),
    openDayOff: (entry) => openDayOff(app, entry),

    toggleClock() {
      // A double tap must not start and stop at once.
      const now = Date.now();
      if (now - lastToggle < 700) return;
      lastToggle = now;
      const before = store.state;
      const undo = { label: t('undo'), run: () => saving(() => store.replace(before)) };
      const { active } = before;
      if (!active) {
        const started = app.update((s) => { s.active ??= { day: dayOf(now), in: minuteOf(now), since: now }; });
        if (started) toast(t('started', { time: timeOfDay(minuteOf(now)) }), undo);
      } else if (looksForgotten(active, planOn(before.plans, active.day), now)) askForgotten();
      else {
        const entry = finish(active, now);
        if (entry.out > entry.in) app.stopWith(entry, undo);
        else if (app.update((s) => { s.active = null; })) toast(t('tooShort'), undo);
      }
    },
    stopWith(entry, undo) {
      const { day } = store.state.active;
      const stopped = app.update((s) => {
        s.active = null;
        s.days[day] = [...(s.days[day] ?? []), entry].sort((a, b) => a.in - b.in);
      });
      if (stopped) {
        const added = duration(entry.out - entry.in);
        toast(day === dayOf(Date.now()) ? t('stopped', { h: added }) : t('stoppedOn', { h: added, day: fullDay(day) }), undo);
      }
      return stopped;
    },

    /** Change a festival or team holiday for one year: dates, null for not taken, undefined for as calculated. */
    changeHoliday: (key, change) => app.update((s) => {
      if (change === undefined) delete s.changes[key];
      else s.changes[key] = change;
    }),

    async exportMonth(month, days) {
      const who = store.state.name.replace(/[\\/:*?"<>|\s]+/g, '-');
      const name = month.from.slice(0, 7);
      const file = monthWorkbook(days, {
        date: t('dateLabel'), day: t('dayLabel'), in: t('startTime'), out: t('endTime'), hours: t('hoursTitle'), planned: t('plannedLabel'),
        note: t('noteLabel'), total: t('total'), nextDay: t('nextDay'), running: t('stillRunning'), weekday: weekdayName, dayOff: dayOffName,
      }, { name, rightToLeft: document.documentElement.dir === 'rtl' });
      await saveFile(`${['TeamTime', who, name].filter(Boolean).join('-')}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', file);
    },

    async saveBackup() {
      const now = Date.now();
      const text = toBackup({ ...store.state, lastBackup: now }, new Date(now).toISOString());
      if (await saveFile(`TeamTime-backup-${dayOf(now)}.json`, 'application/json', text)) {
        app.update((s) => { s.lastBackup = now; });
        render();
      }
    },
    async chooseBackup() {
      const file = await pickFile('.json,application/json');
      if (!file) return;
      let restored;
      try {
        restored = fromBackup(await file.text());
      } catch (error) {
        console.warn(error);
        toast(t('badBackup'));
        return;
      }
      restored.lang ??= draft?.lang ?? deviceLanguage();
      const apply = () => {
        const ok = saving(() => store.replace(restored));
        if (ok) {
          render();
          toast(t('restored'));
          // A backup from before vacation days and free hours gets the team's values.
          loadTeam();
        }
        return ok;
      };
      if (!store.state) apply();
      else {
        openDialog({
          title: t('restoreTitle'),
          body: h('p', {}, t('restoreBody', { days: countDays(Object.keys(restored.days).length) })),
          submitLabel: t('replace'),
          danger: true,
          submit: apply,
        });
      }
    },
    erase: () => openDialog({
      title: t('eraseTitle'),
      body: h('p', {}, t('eraseBody')),
      submitLabel: t('erase'),
      danger: true,
      submit: () => {
        hideToast();
        storage.removeItem(SEEN_KEY);
        store.erase();
        window.scrollTo(0, 0);
      },
    }),

    canInstall: () => {
      const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
      return !installed && Boolean(app.installPrompt || safari);
    },
    /** How to install in Safari, which has no button for it. */
    installSteps: () => t(touchApple ? 'safariIos' : 'safariMac'),
    installDismissed: () => storage.getItem(DISMISSED_KEY) !== null,
    async install() {
      const prompt = app.installPrompt;
      app.installPrompt = null;
      await prompt.prompt();
      render();
    },
    dismissInstall() {
      storage.setItem(DISMISSED_KEY, '1');
      render();
    },

    /** When the app was last open while the clock ran. A computer often sleeps soon after its owner leaves. */
    lastSeen: () => Number(storage.getItem(SEEN_KEY)) || null,
  };

  function markSeen() {
    if (!store.state?.active) return;
    try {
      storage.setItem(SEEN_KEY, String(Date.now()));
    } catch {
      // Only a hint for later, so a full storage doesn't matter here.
    }
  }

  // Screens

  function build() {
    if (!store.state) {
      draft ??= { ...newState(app.team, dayOf(Date.now())), lang: deviceLanguage() };
      applyLanguage(draft.lang);
      root.dataset.tab = 'setup';
      root.removeAttribute('data-compact');
      document.title = 'TeamTime';
      navigator.clearAppBadge?.().catch(() => {});
      root.replaceChildren(...setupScreen(draft, {
        damaged: store.damaged,
        installSteps: app.canInstall() && !app.installPrompt ? app.installSteps() : null,
        begin: (state) => {
          if (!saving(() => store.replace(state))) return;
          window.scrollTo(0, 0);
          navigator.storage?.persist?.();
        },
        restore: app.chooseBackup,
        redraw: () => refocus(build),
      }));
      clock = null;
      return;
    }
    draft = null;
    applyLanguage(store.state.lang ?? deviceLanguage());
    clock = createClock(app);
    view = h('main', { class: 'view' });
    tabs = h('nav', { class: 'tabs' }, Object.keys(VIEWS).map((id) => h('a', { href: `#${id}`, id: `tab-${id}` }, icon(id === 'daysOff' ? 'holiday' : id), h('span', {}, t(id)))));
    root.replaceChildren(clock.el, tabs, view);
    render();
  }

  /** Redraw while keeping the keyboard focus on the same control. */
  function refocus(draw) {
    const { id } = document.activeElement ?? {};
    draw();
    if (id) document.getElementById(id)?.focus({ preventScroll: true });
  }

  function render() {
    if (!clock) return;
    refocus(() => {
      app.now = Date.now();
      root.dataset.tab = app.tab;
      root.toggleAttribute('data-compact', app.tab !== 'week');
      for (const link of tabs.children) {
        if (link.id === `tab-${app.tab}`) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
      clock.refresh();
      view.replaceChildren(VIEWS[app.tab](app));
    });
    if (store.state.active) navigator.setAppBadge?.().catch(() => {});
    else navigator.clearAppBadge?.().catch(() => {});
  }

  /** Show new data. Settings is left alone, because redrawing a form can swallow a click or half-typed text. */
  function showChanges() {
    if (app.tab !== 'settings') render();
    else if (clock) {
      app.now = Date.now();
      clock.refresh();
    }
  }

  let shownLanguage;
  store.subscribe((state) => {
    const language = state && (state.lang ?? deviceLanguage());
    const rebuild = !state || !clock || language !== shownLanguage;
    shownLanguage = language;
    if (rebuild) refocus(build);
    else showChanges();
  });

  function showTab() {
    const tab = location.hash.slice(1);
    app.tab = VIEWS[tab] ? tab : 'week';
    render();
    window.scrollTo(0, 0);
  }

  // Time passing

  function askForgotten() {
    if (document.querySelector('dialog[open]')) return;
    openForgotten(app, { oncancel: () => { snoozed = true; } });
  }

  function tick() {
    if (!clock) return;
    app.now = Date.now();
    const minute = Math.floor(app.now / 60_000);
    if (minute === shownMinute) {
      clock.tick();
      return;
    }
    shownMinute = minute;
    showChanges();
    const { active, plans } = store.state;
    // The dialog reads when the app was last open, so that is only updated after it.
    if (active && !snoozed && looksForgotten(active, planOn(plans, active.day), app.now)) askForgotten();
    markSeen();
  }

  // The team's shared settings

  async function loadTeam() {
    try {
      const response = await fetch('team.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`team.json: ${response.status}`);
      const raw = await response.json();
      const { team, problems } = readTeam(raw);
      for (const problem of problems) console.warn(`team.json: ${problem}`);
      app.team = team;
      storage.setItem(TEAM_KEY, JSON.stringify(raw));
      // Only from a team.json fetched just now: the copy saved earlier can be older than these settings.
      const s = store.state;
      if (s && (s.vacationDays === undefined || s.freeMinutes === undefined)) {
        try {
          store.update((next) => fillNewRules(next, team));
        } catch (error) {
          console.warn(error);
        }
      }
      showChanges();
    } catch (error) {
      console.warn('Using the last known team settings.', error);
    }
  }

  async function begin() {
    store.open();
    const known = storage.getItem(TEAM_KEY);
    if (known) app.team = readTeam(JSON.parse(known)).team;
    const loading = loadTeam();
    // Only a new person has to wait, because their week starts from the team's settings.
    if (!store.state) await Promise.race([loading, wait(3000)]);
    app.tab = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'week';
    shownLanguage = store.state ? store.state.lang ?? deviceLanguage() : null;
    build();
    tick();
    setInterval(tick, 1000);
  }

  window.addEventListener('hashchange', showTab);
  window.addEventListener('storage', (e) => store.reload(e.key));
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    app.installPrompt = e;
    render();
  });
  window.addEventListener('appinstalled', () => {
    app.installPrompt = null;
    render();
  });
  window.addEventListener('pagehide', markSeen);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') {
      markSeen();
      return;
    }
    snoozed = false;
    shownMinute = 0;
    tick();
    loadTeam();
  });
  begin();
}

/** Keep a copy of the app for use offline, and offer new versions when they are ready. */
async function keepOffline() {
  if (version === 'dev' || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.register('sw.js');
  const offer = (worker) => toast(t('updateReady'), {
    label: t('reload'),
    run: () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      worker.postMessage('activate');
    },
  }, { stay: true });
  const isUpdate = () => Boolean(navigator.serviceWorker.controller);
  if (registration.waiting && isUpdate()) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && isUpdate()) offer(worker);
    });
  });
  // Any later message replaces the offer, so it comes back whenever the app is in front again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (registration.waiting && isUpdate()) offer(registration.waiting);
    registration.update().catch(() => {});
  });
}

applyLanguage(deviceLanguage());
const storage = openStorage();
if (storage) {
  run(storage);
  keepOffline().catch((error) => console.warn('Offline use is not available.', error));
} else {
  root.replaceChildren(h('main', { class: 'view' }, h('h1', {}, 'TeamTime'), h('p', {}, t('noStorage'))));
}
