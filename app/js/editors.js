// Form parts used both in the first setup and later in the app.

import { FESTIVALS, nextFestival } from './daysoff.js';
import { yearOf } from './dates.js';
import { MAX_VACATION_DAYS, sampleDay } from './team.js';
import { field, h, select } from './ui.js';
import { countDays, dateRange, duration, festivalName, t, weekdayName } from './words.js';

const STEP = 15;
const LONGEST = 16 * 60;

/** Hours for each weekday, in the order the person's week runs, with their total beside the heading. `prefix` starts the ids. */
export function planEditor(heading, minutes, weekStart, onchange, prefix = 'plan') {
  const plan = [...minutes];
  const sum = () => t('aWeek', { h: duration(plan.reduce((a, b) => a + b)) });
  const total = h('output', { class: 'plan-total', 'aria-live': 'polite' }, sum());
  const times = Array.from({ length: LONGEST / STEP + 1 }, (_, i) => i * STEP);
  return [h('div', { class: 'plan-head' }, heading, total), h(
    'div',
    { class: 'plan' },
    Array.from({ length: 7 }, (_, i) => (i + weekStart) % 7).map((day) => {
      const options = times.includes(plan[day]) ? times : [...times, plan[day]];
      const id = `${prefix}-${day}`;
      return h(
        'div',
        { class: 'plan-day' },
        h('label', { for: id }, weekdayName(sampleDay(day))),
        select(id, options.map((m) => [m, duration(m)]), plan[day], (value) => {
          plan[day] = value;
          total.textContent = sum();
          onchange([...plan]);
        }),
      );
    }),
  )];
}

/** Vacation days a year. 0 means they aren't counted. */
export const vacationField = (days = 0, onchange) => field(
  t('vacationPerYear'),
  select('vacation-days', Array.from({ length: MAX_VACATION_DAYS + 1 }, (_, n) => [n, n ? countDays(n) : t('notCounted')]), days, onchange),
  t('vacationNote'),
);

/** Free hours a month, in half hours up to 16 hours. 0 means none. */
export function freeTimeField(minutes = 0, onchange) {
  const steps = Array.from({ length: 33 }, (_, i) => i * 30);
  const values = steps.includes(minutes) ? steps : [...steps, minutes].sort((a, b) => a - b);
  return field(
    t('freePerMonth'),
    select('free-hours', values.map((m) => [m, m ? duration(m) : t('noFreeHours')]), minutes, onchange),
    t('freeNote'),
  );
}

export const weekStartField = (weekStart, onchange) => field(
  t('weekStarts'),
  select('week-start', [6, 0, 1, 2, 3, 4, 5].map((day) => [day, weekdayName(sampleDay(day))]), weekStart, onchange),
);

/** Tick the festivals the office takes off, and for how many days. `onchange(id, days)` gets 0 when unticked. */
export function festivalEditor(chosen, today, onchange) {
  const list = FESTIVALS
    .map((f) => ({ ...f, next: nextFestival(f.id, today) }))
    .filter((f) => f.next)
    .sort((a, b) => (a.next.day < b.next.day ? -1 : 1));
  return h('ul', { class: 'festivals' }, list.map(({ id, days, next }) => {
    const name = festivalName(id);
    const length = chosen[id] ?? days;
    const lengths = Array.from({ length: 10 }, (_, i) => i + 1);
    if (!lengths.includes(length)) lengths.push(length);
    const count = select(
      `days-${id}`,
      lengths.map((n) => [n, countDays(n)]),
      length,
      (value) => onchange(id, value),
      { 'aria-label': t('daysFor', { name }), hidden: !chosen[id] },
    );
    const tick = h('input', {
      type: 'checkbox',
      id: `festival-${id}`,
      checked: Boolean(chosen[id]),
      onchange: (e) => {
        count.hidden = !e.target.checked;
        onchange(id, e.target.checked ? Number(count.value) : 0);
      },
    });
    return h('li', {}, h('label', {}, tick, h('span', {}, h('b', {}, name), h('span', {}, dateRange(next.day, next.day, yearOf(today))))), count);
  }));
}
