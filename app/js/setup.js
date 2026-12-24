// The first screen: the person's week, time off, holidays and name, with the skyline as a live preview.

import { addDays, dayOf, fullYear, isDay, weekRange, weekday } from './dates.js';
import { city, onFloorChange, scenery } from './city.js';
import { festivalEditor, freeTimeField, planEditor, vacationField, weekStartField } from './editors.js';
import { brand, button, choice, field, h } from './ui.js';
import { languages, listOf, t } from './words.js';

/**
 * What to know about the team's settings: 'missing' when the form had to start without them, 'arrived' when they came
 * after the person had already chosen something, or null.
 */
export function teamNotice(state, { retryTeam, useTeam }) {
  const missing = state === 'missing';
  return h(
    'div',
    { class: 'notice', id: 'team-notice', hidden: !state },
    h('p', {}, t(missing ? 'teamMissing' : 'teamArrived')),
    missing ? button(t('tryAgain'), retryTeam, { id: 'team-button' }) : button(t('useTeam'), useTeam, { cls: 'btn-main', id: 'team-button' }),
  );
}

/**
 * `draft` is a new, unsaved state. `installSteps` is set in Safari, where the installed app can't see
 * what was entered in the browser, so people need to install first. `fromLink` is set when the draft
 * comes from rules someone shared, with the names of the holidays it adds.
 */
export function setupScreen(draft, { damaged, installSteps, fromLink, team, begin, restore, redraw, ...actions }) {
  const today = dayOf(Date.now());
  const skyline = h('div', { class: 'skyline' });

  function drawWeek() {
    const { from } = weekRange(today, draft.weekStart);
    const { minutes } = draft.plans[0];
    const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => {
      const plan = minutes[weekday(day)];
      return { day, entries: [], running: null, worked: 0, plan, off: null, target: plan, saved: 0 };
    });
    skyline.replaceChildren(city(days));
  }
  drawWeek();
  onFloorChange(drawWeek);

  const name = h('input', {
    type: 'text', id: 'name', value: draft.name, maxlength: 80, autocomplete: 'given-name', oninput: (e) => { draft.name = e.target.value; },
  });

  /** The plan counts from the first week, so changing it later leaves the weeks before that as they were. */
  const planFromStart = () => { draft.plans[0].from = weekRange(draft.startDate, draft.weekStart).from; };
  const startDate = h('input', {
    type: 'date',
    id: 'start-date',
    value: draft.startDate,
    max: today,
    // Also comes after each digit of a year, so the box itself is only put right once the person leaves it.
    onchange: (e) => {
      const day = fullYear(e.target.value);
      draft.startDate = isDay(day) && day >= '2000-01-01' && day <= today ? day : today;
      planFromStart();
    },
    onblur: (e) => { e.target.value = draft.startDate; },
  });

  return [
    h(
      'section',
      { class: 'clock clock-setup', 'data-on': 'false' },
      h('div', { class: 'sky' }, scenery(), h('div', { class: 'now' }, brand(), h('h1', { class: 'state' }, t('setupTitle')), h('p', { class: 'hint' }, t('setupPicture'))), skyline),
    ),
    h('main', { class: 'view' }, h(
      'form',
      {
        class: 'setup',
        onsubmit: (e) => {
          e.preventDefault();
          begin({ ...draft, name: draft.name.trim() });
        },
      },
      damaged && h('div', { class: 'notice' }, h('p', {}, t('damaged', { button: t('haveBackup') }))),
      installSteps && h('div', { class: 'notice' }, h('p', {}, h('b', {}, t('installFirst')), ' ', t('installFirstSafari', { steps: installSteps }))),
      fromLink && h(
        'div',
        { class: 'notice', id: 'from-link' },
        h(
          'p',
          {},
          h('b', {}, t('linkTitle')),
          ' ',
          t('linkNote'),
          fromLink.holidays.length > 0 && ` ${t('linkHolidays', { names: listOf(fromLink.holidays) })}`,
        ),
      ),
      teamNotice(team, actions),
      h(
        'div',
        { class: 'setup-top' },
        choice('lang', t('language'), Object.entries(languages), draft.lang, (lang) => { draft.lang = lang; redraw(); }),
        button(t('haveBackup'), restore, { id: 'restore-backup' }),
      ),
      h(
        'div',
        { class: 'group' },
        planEditor(h('h2', {}, t('setupHours')), draft.plans[0].minutes, draft.weekStart, (minutes) => {
          draft.plans[0].minutes = minutes;
          drawWeek();
        }),
        h(
          'div',
          { class: 'fields' },
          weekStartField(draft.weekStart, (weekStart) => {
            draft.weekStart = weekStart;
            planFromStart();
            redraw();
          }),
          field(t('countFrom'), startDate, t('countNoteSetup')),
        ),
      ),
      h(
        'div',
        { class: 'group' },
        h('h2', {}, t('timeOff')),
        h('p', { class: 'note' }, t('setupTimeOff')),
        h(
          'div',
          { class: 'fields' },
          vacationField(draft.vacationDays, (days) => { draft.vacationDays = days; }),
          freeTimeField(draft.freeMinutes, (minutes) => { draft.freeMinutes = minutes; }),
        ),
      ),
      h(
        'div',
        { class: 'group' },
        h('h2', {}, t('officeHolidays')),
        h('p', { class: 'note' }, t('setupHolidays')),
        festivalEditor(draft.festivals, today, (id, days) => {
          if (days) draft.festivals[id] = days;
          else delete draft.festivals[id];
        }),
      ),
      h('div', { class: 'group' }, field(t('nameOptional'), name, t('staysHere'))),
      // Everything above is filled in already, so the way on is always in view.
      h(
        'div',
        { class: 'begin' },
        h('p', { class: 'note' }, t('changeLater')),
        h('button', { type: 'submit', class: 'btn btn-main btn-large', id: 'begin' }, t('begin')),
      ),
    )),
  ];
}
