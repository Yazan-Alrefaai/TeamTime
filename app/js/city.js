// The week as a skyline. Each day is a building, each planned hour is a floor, and every 15 minutes
// worked lights one window. Hours over the plan are extra floors above a white roof line.
// A building is never taller than ten full floors, so the button below the skyline always stays in view.

import { weekday } from './dates.js';
import { h, iconPath, svg } from './ui.js';
import { describeDay, dayOffName, duration, t, weekdayShort } from './words.js';

const WIDTH = 44;
const EDGE = 4;
const PANE = 7.5;
const GAP = 2;
const PER_FLOOR = 4;
const MINUTES = 15;
const ROOF = 14;
const MOST_FLOORS = 10;

// Tall windows get taller floors, so the skyline fills the panel. Small laptops get lower ones, so the totals still fit.
const tall = globalThis.matchMedia('(min-width: 960px) and (min-height: 840px)');
const low = globalThis.matchMedia('(min-width: 960px) and (max-height: 649px)');
let FLOOR;
let PANE_HEIGHT;

/** The height of a floor and its windows. */
function floorSize() {
  if (tall.matches) return [18, 13];
  return low.matches ? [9.5, 6] : [12, 8];
}

/** Only one skyline is on screen at a time, so a new listener replaces the last one. */
export function onFloorChange(redraw) {
  tall.onchange = redraw;
  low.onchange = redraw;
}

const floors = (minutes) => Math.ceil(minutes / 60);
const isWaiting = (d) => !d.off && d.plan > 0 && !d.target;

/** A day in a few words, for pointing at its building. */
function tipOf(d, today) {
  if (d.off && !d.worked) return dayOffName(d.off);
  if (isWaiting(d)) return t('beforeStart');
  if (!d.target) return d.worked ? duration(d.worked) : t('noPlan');
  return d.day > today ? t('planned', { h: duration(d.target) }) : `${duration(d.worked)} ${t('of', { h: duration(d.target) })}`;
}

/** The minutes a day's building has windows for: planned ones, and extra ones above the roof line. */
function sizeOf(d) {
  const planned = d.off ? d.target : d.plan;
  const extra = Math.max(0, d.worked - planned);
  // While the clock runs, the window being worked on now needs a place, even on the hour.
  return { planned, extra, extraRoom: extra && d.running ? extra + 1 : extra };
}

/** Set the height of a floor for these days. A day with too many floors makes them lower on every building. */
function measure(days) {
  const tallest = Math.max(...days.map(sizeOf).map(({ planned, extraRoom }) => floors(planned) + floors(extraRoom)));
  // A quarter floor is left for the roof line.
  const squeeze = tallest > MOST_FLOORS ? (MOST_FLOORS - 0.25) / tallest : 1;
  [FLOOR, PANE_HEIGHT] = floorSize().map((height) => height * squeeze);
}

const rect = (x, y, width, height, cls) => svg('rect', { x, y, width, height, class: cls });

/** A block of floors standing on `ground`, holding `planned` minutes of windows with `lit` minutes on. */
function block(ground, planned, lit, running) {
  const panes = Math.ceil(planned / MINUTES);
  const fullFloors = Math.floor(panes / PER_FLOOR);
  const rest = panes % PER_FLOOR;
  const height = fullFloors * FLOOR + (fullFloors ? 3 : 0);
  const parts = [];
  if (fullFloors) parts.push(rect(0, ground - height, WIDTH, height, 'tower'), rect(WIDTH - 3, ground - height, 3, height, 'shade'));
  // An unfinished hour is a narrower top floor.
  const restWidth = EDGE * 2 + rest * PANE + (rest - 1) * GAP;
  if (rest) parts.push(rect(0, ground - fullFloors * FLOOR - FLOOR - 3, restWidth, FLOOR + 3, 'tower'));

  for (let i = 0; i < panes; i += 1) {
    const x = EDGE + (i % PER_FLOOR) * (PANE + GAP);
    const y = ground - Math.floor(i / PER_FLOOR) * FLOOR - PANE_HEIGHT - 2;
    const share = Math.min(1, Math.max(0, lit / MINUTES - i));
    parts.push(rect(x, y, PANE, PANE_HEIGHT, 'pane'));
    if (running && i === Math.floor(lit / MINUTES)) parts.push(rect(x, y, PANE, PANE_HEIGHT, 'lit pulse'));
    else if (share > 0) parts.push(rect(x, y + PANE_HEIGHT * (1 - share), PANE, PANE_HEIGHT * share, 'lit'));
  }
  const top = ground - (rest ? (fullFloors + 1) * FLOOR + 3 : height);
  return { parts, top, flat: !rest };
}

const ROOFS = [
  (y) => [rect(26, y - 9, 12, 7, 'tower'), rect(28, y - 2, 2, 2, 'tower'), rect(34, y - 2, 2, 2, 'tower')],
  (y) => [rect(34, y - 13, 1.6, 13, 'tower'), rect(30.5, y - 11, 8.6, 1.4, 'tower'), rect(32, y - 8, 5.6, 1.4, 'tower')],
  (y) => [rect(24, y - 6, 13, 6, 'tower')],
];

function building(d) {
  const { planned, extra, extraRoom } = sizeOf(d);
  const height = (minutes) => (minutes ? floors(minutes) * FLOOR + 3 : 0);
  const ground = ROOF + height(planned) + height(extraRoom) + 3;

  const base = planned
    ? block(ground, planned, Math.min(d.worked, planned), d.running && d.worked < planned)
    : { parts: [], top: ground, flat: true };
  let top = base;
  const parts = [...base.parts];
  if (extraRoom || (d.running && !planned)) {
    const line = base.top - 2;
    top = block(line, Math.max(extraRoom, 1), extra, d.running);
    parts.push(...top.parts, rect(0, line, WIDTH, 2, 'roofline'));
  }
  if (top.flat) parts.push(...ROOFS[weekday(d.day) % ROOFS.length](top.top));
  return svg('svg', { viewBox: `0 0 ${WIDTH} ${ground}`, 'aria-hidden': 'true' }, parts);
}

function park(off) {
  const tree = (x, r, ground) => [
    rect(x - 1.2, ground - r, 2.4, r, 'tree'),
    svg('circle', { cx: x, cy: ground - r * 1.9, r, class: 'tree' }),
  ];
  return svg(
    'svg',
    { viewBox: `0 0 ${WIDTH} 56`, 'aria-hidden': 'true' },
    tree(14, 9.5, 56),
    tree(32, 7, 56),
    off && svg('path', { d: iconPath(off.kind), class: 'sign', transform: 'translate(13 0) scale(.75)' }),
  );
}

/** `onpick` makes each day a button. Without it the skyline is only a picture. */
export function city(days, { today, onpick } = {}) {
  measure(days);
  return h('div', { class: 'city', role: 'group', 'aria-label': t('yourWeek') }, days.map((d) => {
    const empty = !d.worked && !d.running && (d.off ? !d.target : !d.plan);
    const inside = [
      empty ? park(d.off) : building(d),
      h('span', { class: 'lot-day', 'aria-hidden': 'true' }, h('span', {}, weekdayShort(d.day))),
      onpick && h('span', { class: 'tip', 'aria-hidden': 'true' }, tipOf(d, today)),
    ];
    const props = { class: 'lot', 'data-today': d.day === today, 'data-waiting': isWaiting(d) };
    return onpick
      ? h('button', { ...props, type: 'button', id: `lot-${d.day}`, 'aria-label': describeDay(d, today), onclick: () => onpick(d.day) }, inside)
      : h('div', props, inside);
  }));
}

const rand = (seed) => {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return x / 2147483647;
  };
};

/** Moon, sun, stars, clouds and far-off buildings behind the skyline. */
export function scenery() {
  const next = rand(11);
  // Around the words and the time, never behind them.
  const stars = [];
  while (stars.length < 24) {
    const [cx, cy, r] = [next() * 400, next() * 290, 0.7 + next() * 1.1];
    if (cx > 270 || cy < 12 || cy > 225) stars.push(svg('circle', { cx, cy, r }));
  }
  let x = 0;
  let far = 'M0 120';
  while (x < 1200) {
    const width = 18 + next() * 34;
    const top = 30 + next() * 62;
    far += `V${top.toFixed(0)}h${width.toFixed(0)}`;
    x += width;
  }
  const cloud = (cx, cy, size) => svg('path', {
    transform: `translate(${cx} ${cy}) scale(${size})`,
    d: 'M0 20a10 10 0 0 1 4-19 15 15 0 0 1 28-3 12 12 0 0 1 21 5 9 9 0 0 1 1 17z',
  });
  return h(
    'div',
    { class: 'scenery', 'aria-hidden': 'true' },
    svg('svg', { class: 'stars', viewBox: '0 0 400 300', preserveAspectRatio: 'xMidYMin slice' }, stars),
    h('span', { class: 'moon' }),
    h('span', { class: 'sun' }),
    svg('svg', { class: 'clouds', viewBox: '0 0 160 80' }, cloud(84, 44, 1), cloud(16, 20, 0.6)),
    svg('svg', { class: 'far', viewBox: '0 0 1200 120', preserveAspectRatio: 'xMinYMax slice' }, svg('path', { d: `${far}V120z` })),
  );
}
