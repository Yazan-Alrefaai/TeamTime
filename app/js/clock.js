// The panel that is always there: the running clock, the switch, the skyline and the two totals.

import { dayOf, minuteOf, monthRange, weekRange } from './dates.js';
import { city, onFloorChange, scenery } from './city.js';
import { DAY_MINUTES, daysIn, isPlanned, sumUp, withFreeTime } from './hours.js';
import { brand, h, icon, meter } from './ui.js';
import { dayOffName, duration, fullDay, standing, t, timeOfDay, weekdayName } from './words.js';

const SKY = { true: '#45d2c4', false: '#1b2478' };
const pad = (n) => String(n).padStart(2, '0');

function headline(active, today) {
  if (!active) return t('offWork');
  const time = timeOfDay(active.in);
  return active.day === today ? t('atWork', { time }) : t('atWorkFrom', { day: weekdayName(active.day), time });
}

/** `name` is the weekday of a clock that started before today. */
function hint(d, now, name) {
  if (d.running?.minutes === DAY_MINUTES) return t('forgotHint');
  const left = d.target - d.worked;
  if (!d.target) {
    if (d.running || d.worked) return name ? t('allExtraOn', { day: name }) : t('allExtra');
    return d.off ? t('offToday', { name: dayOffName(d.off) }) : t('freeToday');
  }
  const h = duration(d.target);
  if (left < 0) return t(name ? 'doneExtraOn' : 'doneExtra', { h, extra: duration(-left), day: name });
  if (left === 0) return t(name ? 'doneOn' : 'doneToday', { h, day: name });
  if (d.running) {
    const end = now + left * 60_000;
    const time = timeOfDay(minuteOf(end));
    // Midnight itself still ends today.
    const isLater = dayOf(end - 60_000) > dayOf(now);
    return t('toGo', { left: duration(left), time: isLater ? t('timeNextDay', { time }) : time });
  }
  return d.worked ? t('leftToday', { left: duration(left), h }) : t('plannedToday', { h });
}

/** With nothing planned there is nothing to compare with, the same as on the pages. */
const totalBlock = (label, total) => h(
  'div',
  { class: 'sum' },
  h('h2', {}, label),
  h('p', { class: 'sum-value' }, h('b', {}, duration(total.worked)), ' ', total.target > 0 && h('span', {}, t('of', { h: duration(total.target) }))),
  meter(total.worked, total.target),
  isPlanned(total) && (total.worked > 0 || total.target > 0) && h('p', { class: 'sum-standing' }, standing(total, false)),
);

export function createClock(app) {
  const hello = h('p', { class: 'hello' });
  const date = h('p', { class: 'date' });
  const state = h('h1', { class: 'state' });
  const main = h('span');
  const seconds = h('span', { class: 'seconds' });
  const hintLine = h('p', { class: 'hint' });
  const skyline = h('div', { class: 'skyline' });
  const label = h('span', { class: 'switch-label' });
  const fixLabel = h('span');
  const sums = h('div', { class: 'sums' });
  const el = h(
    'section',
    { class: 'clock', 'aria-label': 'TeamTime' },
    h(
      'div',
      { class: 'sky' },
      scenery(),
      h(
        'div',
        { class: 'now' },
        brand(),
        hello,
        date,
        state,
        h('p', { class: 'timer', dir: 'ltr', role: 'timer' }, main, seconds),
        hintLine,
      ),
      skyline,
    ),
    h(
      'div',
      { class: 'ground' },
      h(
        'div',
        { class: 'controls' },
        h('button', { type: 'button', class: 'switch', id: 'switch', onclick: (e) => app.toggleClock(e) }, h('span', { class: 'knob' }), label),
        // For hours the clock missed: a forgotten start, a forgotten stop, or a time to correct.
        h('button', { type: 'button', class: 'fix-day', id: 'fix-day', onclick: () => app.openDay(app.state.active?.day ?? dayOf(app.now)) }, icon('pencil'), fixLabel),
      ),
      sums,
    ),
  );

  function tick() {
    const { active, days } = app.state;
    const day = active?.day ?? dayOf(app.now);
    const before = (days[day] ?? []).reduce((sum, e) => sum + e.out - e.in, 0) * 60;
    const running = active ? Math.max(0, Math.floor((app.now - active.since) / 1000)) : 0;
    // A clock left running stops counting after a day, the same as in the totals.
    const most = DAY_MINUTES * 60;
    const total = before + Math.min(most, running);
    const text = `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}`;
    main.textContent = text;
    seconds.textContent = active && running < most ? `:${pad(total % 60)}` : '';
    el.dataset.beat = running % 2 ? 'off' : 'on';
    const title = active ? `${text} TeamTime` : 'TeamTime';
    if (document.title !== title) document.title = title;
  }

  function refresh() {
    const { state: s, team, now } = app;
    const today = dayOf(now);
    const day = s.active?.day ?? today;
    const period = ({ from, to }) => daysIn(s, team, from, to, now);
    const week = period(weekRange(today, s.weekStart));
    const on = Boolean(s.active);
    // A night shift belongs to the day it started, so after midnight the texts can't say today.
    const name = day === today ? '' : weekdayName(day);

    el.dataset.on = on;
    document.querySelector('meta[name=theme-color]').content = SKY[on];
    hello.textContent = s.name ? t('hello', { name: s.name }) : '';
    date.textContent = fullDay(today);
    state.textContent = headline(s.active, today);
    hintLine.textContent = hint(period({ from: day, to: day })[0], now, name);
    skyline.replaceChildren(city(week, { today, onpick: app.openDay }));
    label.textContent = t(on ? 'stop' : 'start');
    fixLabel.textContent = name ? t('editDay', { day: name }) : t('editToday');
    sums.replaceChildren(
      totalBlock(t('thisWeek'), sumUp(week, today)),
      totalBlock(t('thisMonth'), withFreeTime(sumUp(period(monthRange(today)), today), s.freeMinutes)),
    );
    tick();
  }

  onFloorChange(refresh);
  return { el, refresh, tick };
}
