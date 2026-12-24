// Small building blocks for the page. Text always goes in as text, never as HTML.

import { t } from './words.js';

function build(el, props, children) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'vars') for (const [name, v] of Object.entries(value)) el.style.setProperty(name, v);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((child) => child != null && child !== false));
  return el;
}

export const h = (tag, props, ...children) => build(document.createElement(tag), props, children);
export const svg = (tag, props, ...children) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), props, children);

/** An eight-pointed star around a point, as a path. */
function star(cx, cy, r) {
  const points = Array.from({ length: 16 }, (_, i) => {
    const reach = i % 2 ? r * 0.74 : r;
    const angle = (i * Math.PI) / 8;
    return `${(cx + reach * Math.sin(angle)).toFixed(2)} ${(cy - reach * Math.cos(angle)).toFixed(2)}`;
  });
  return `M${points.join('L')}Z`;
}

const LINES = {
  week: 'M3 21h18M5 21V11h4v10M9 21V4h6v17M15 21v-7h4v7',
  month: 'M4 6h16v14H4zM4 11h16M8 3v5M16 3v5',
  daysOff: 'M12 3v2M3 13a9 8.5 0 0 1 18 0zM12 13v5.2a2.3 2.3 0 0 0 4.6 0',
  settings: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5v6M8 13v6',
  previous: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
};
const SHAPES = {
  holiday: star(12, 12, 10),
  vacation: 'M2 12A10 10 0 0 1 22 12Q19.5 10 17 12Q14.5 10 12 12Q9.5 10 7 12Q4.5 10 2 12ZM11 11H13V18.5A3 3 0 0 1 7 18.5H9A1 1 0 0 0 11 18.5Z',
  sick: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
};

export function icon(name, cls = '') {
  const path = SHAPES[name]
    ? svg('path', { d: SHAPES[name], fill: 'currentColor' })
    : svg('path', { d: LINES[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  return svg('svg', { viewBox: '0 0 24 24', class: `icon icon-${name} ${cls}`, 'aria-hidden': 'true' }, path);
}

export const iconPath = (name) => SHAPES[name];

/** The app's icon and name, at the top of the clock panel. The panel's own label already says TeamTime. */
export const brand = () => h(
  'p',
  { class: 'brand', 'aria-hidden': 'true' },
  h('img', { src: 'icons/icon.svg', alt: '', width: 28, height: 28 }),
  h('span', {}, 'TeamTime'),
);

export const button = (label, onclick, { cls = '', iconName, ...props } = {}) => h(
  'button',
  { type: 'button', class: `btn ${cls}`, onclick, ...props },
  iconName && icon(iconName),
  h('span', {}, label),
);

/** A filled bar for worked hours against planned hours. The numbers are always beside it as text. */
export const meter = (worked, target) => h(
  'span',
  { class: 'meter', 'aria-hidden': 'true' },
  h('span', { vars: { '--fill': target ? Math.min(1, worked / target) : Number(worked > 0) } }),
);

/** A label, its control, an optional note, and an optional place for an error. */
export function field(label, control, note, error) {
  if (note) control.setAttribute('aria-describedby', `${control.id}-note`);
  return h(
    'div',
    { class: 'field' },
    h('label', { for: control.id }, label),
    control,
    error,
    note && h('p', { class: 'note', id: `${control.id}-note` }, note),
  );
}

/** One choice out of a few, shown side by side. */
export function choice(name, legend, options, selected, onchange) {
  return h(
    'fieldset',
    { class: 'choice', 'data-count': options.length },
    h('legend', {}, legend),
    h('div', { class: 'choice-options' }, options.map(([value, label, iconName]) => h(
      'label',
      {},
      h('input', { type: 'radio', name, value, id: `${name}-${value}`, checked: value === selected, onchange: () => onchange(value) }),
      h('span', {}, iconName && icon(iconName), label),
    ))),
  );
}

export function select(id, options, selected, onchange, props = {}) {
  return h(
    'select',
    { id, ...props, onchange: (e) => onchange(Number(e.target.value)) },
    options.map(([value, label]) => h('option', { value, selected: value === selected }, label)),
  );
}

let toastTimer;

export function hideToast() {
  clearTimeout(toastTimer);
  document.getElementById('toast').replaceChildren();
}

export function toast(message, action, { stay = false } = {}) {
  hideToast();
  const box = h(
    'div',
    { class: 'toast-box' },
    h('span', {}, message),
    action && h('button', { type: 'button', id: action.id, 'aria-keyshortcuts': action.keys, onclick: () => { hideToast(); action.run(); } }, action.label),
  );
  document.getElementById('toast').append(box);
  // It goes after a while, but not from under someone's mouse or keyboard. A button in it takes longer to reach.
  const go = () => {
    if (box.matches(':hover, :focus-within')) toastTimer = setTimeout(go, 1000);
    else hideToast();
  };
  if (!stay) toastTimer = setTimeout(go, action ? 15_000 : 8000);
}

/**
 * Many people double-click everything. Their second click only counts on the control that got the first one, so it
 * can't hit what that one opened, uncovered or moved. On a busy computer, the same goes for clicks made before the
 * page could show what the first one did. And a finger that stays on Enter presses a button once.
 */
export function guardDoubleClicks() {
  const controlOf = (el) => {
    const control = el.closest?.('button, a, input, select, summary, label');
    return control?.control ?? control; // A label stands for its field.
  };
  let first = null;
  const check = (e) => {
    if (!e.detail || !e.timeStamp) return; // By keyboard, by the app itself, or in a browser that doesn't say when.
    const control = controlOf(e.target);
    const isSecond = first && e.timeStamp < first.shown + 500 && Math.hypot(e.clientX - first.x, e.clientY - first.y) < 30;
    // A redrawn control is another element with the same id.
    const isSame = isSecond && (control === first.control || (control?.id && control.id === first.control?.id));
    if (isSecond && !isSame) {
      e.preventDefault();
      e.stopPropagation();
    } else if (e.type === 'click') {
      const click = { control, x: e.clientX, y: e.clientY, shown: Infinity };
      first = click;
      setTimeout(() => { click.shown = performance.now(); });
    }
  };
  window.addEventListener('mousedown', check, true);
  window.addEventListener('click', check, true);
  window.addEventListener('keydown', (e) => {
    // Only the arrows are for pressing again and again.
    if (e.repeat && e.key === 'Enter' && !e.target.closest?.('.arrows')) e.preventDefault();
  }, true);
}

/**
 * Show a dialog with a form. `submit` runs on the main button and may return false to keep it open.
 * Focus goes back to where it was, even if that part of the page was redrawn meanwhile.
 * Returns `{ close, isOpen }`.
 */
export function openDialog({ title, subtitle, body, submitLabel, submit, danger, secondary, oncancel }) {
  const returnTo = document.activeElement?.id;
  let cancelled = true;
  let finished = false;
  // Runs once, whether the dialog was closed here or with the Escape key. The close event can come late.
  const finish = () => {
    if (finished) return;
    finished = true;
    dialog.remove();
    if (cancelled) oncancel?.();
    if (returnTo) document.getElementById(returnTo)?.focus({ preventScroll: true });
  };
  const close = () => {
    dialog.close();
    finish();
  };
  const form = h(
    'form',
    {
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        if (submit() === false) return;
        cancelled = false;
        close();
      },
    },
    h('header', {}, h('h2', { id: 'dialog-title', tabindex: -1, autofocus: true }, title), subtitle && h('p', {}, subtitle)),
    h('div', { class: 'dialog-body' }, body),
    h(
      'footer',
      {},
      secondary && button(secondary.label, () => { cancelled = false; secondary.run(); close(); }, { cls: secondary.cls ?? '' }),
      !secondary?.replacesCancel && button(t('cancel'), close),
      h('button', { type: 'submit', class: `btn ${danger ? 'btn-danger' : 'btn-main'}` }, submitLabel),
    ),
  );
  const dialog = h('dialog', { 'aria-labelledby': 'dialog-title' }, form);
  dialog.addEventListener('close', finish);
  document.body.append(dialog);
  dialog.showModal();
  return { close, isOpen: () => dialog.open };
}

/** Hand a file to the person: the share sheet on phones, a normal download elsewhere. */
export async function saveFile(name, type, text) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  // Some browsers ignore clicks on links that aren't in the page.
  const link = h('a', { href: url, download: name, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Let the person pick a file. Resolves with it, or with null if they cancel. */
export function pickFile(accept) {
  return new Promise((resolve) => {
    // In the page but out of sight, because some browsers ignore clicks on file fields that aren't.
    const input = h('input', { type: 'file', accept, class: 'visually-hidden', tabindex: -1, 'aria-hidden': 'true' });
    const done = (file) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => done(input.files[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    document.body.append(input);
    input.click();
  });
}
