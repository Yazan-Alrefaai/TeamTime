// Turns data into text in the chosen language.

import { utcDate, yearOf } from './dates.js';
import { STRINGS } from './strings.js';

let lang = 'en';
let format = {};

export const languages = { en: 'English', ar: 'العربية' };

/**
 * Arabic as in the first Arabic-speaking country among the device's languages: December is ديسمبر in Egypt and the Gulf,
 * and كانون الأول in Syria and the countries around it, which it also is when no country is given.
 */
function arabic(languages) {
  const country = languages.map((tag) => /^ar-([a-z]{2})$/i.exec(tag)?.[1]).find(Boolean) ?? 'SY';
  // Saudi Arabia's own calendar is the Islamic one, and some countries' own digits aren't the Latin ones.
  return `ar-${country}-u-ca-gregory-nu-latn`;
}

/** Times follow the device's 12 or 24-hour setting, the same as its time pickers do. */
export function setLanguage(next, device = 'en-GB', languages = [device]) {
  lang = next;
  const locale = lang === 'ar' ? arabic(languages) : device.startsWith('en') ? device : 'en-GB';
  const { hourCycle } = new Intl.DateTimeFormat(device, { hour: 'numeric' }).resolvedOptions();
  const twelveHour = hourCycle === 'h11' || hourCycle === 'h12';
  const date = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
  format = {
    weekday: date({ weekday: 'long' }),
    // Full Arabic weekday names don't fit narrow columns, so those use the usual single letters.
    weekdayShort: date({ weekday: lang === 'ar' ? 'narrow' : 'short' }),
    dayNumber: date({ day: 'numeric' }),
    day: date({ day: 'numeric', month: 'long' }),
    dayWithYear: date({ day: 'numeric', month: 'long', year: 'numeric' }),
    fullDay: date({ weekday: 'long', day: 'numeric', month: 'long' }),
    month: date({ month: 'long', year: 'numeric' }),
    time: date({ hour: twelveHour ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: twelveHour ? 'h12' : 'h23' }),
    plural: new Intl.PluralRules(lang),
    list: new Intl.ListFormat(locale, { type: 'conjunction' }),
  };
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);

export const t = (key, values = {}) => fill(STRINGS[lang][key], values);
const count = (forms, n) => fill(forms[format.plural.select(n)] ?? forms.other, { n });
export const countDays = (n) => count(STRINGS[lang].days, n);
export const countWorkdays = (n) => count(STRINGS[lang].workdays, n);

export const listOf = (items) => format.list.format(items);
export const weekdayName = (day) => format.weekday.format(utcDate(day));
export const weekdayShort = (day) => format.weekdayShort.format(utcDate(day));
export const dayNumber = (day) => format.dayNumber.format(utcDate(day));
export const fullDay = (day) => format.fullDay.format(utcDate(day));
export const monthName = (day) => format.month.format(utcDate(day));
/** Its spaces don't break, so "PM" never starts a line on its own. */
export const timeOfDay = (minute) => format.time.format(Date.UTC(2000, 0, 1, 0, minute)).replace(/[ \u202f]/g, '\u00a0');

/** One day or a span of days, with the year only when it isn't the current one. */
export function dateRange(from, to, thisYear) {
  const style = yearOf(from) === thisYear && yearOf(to) === thisYear ? format.day : format.dayWithYear;
  return from === to ? style.format(utcDate(from)) : style.formatRange(utcDate(from), utcDate(to));
}

/** 610 becomes "10h 10m". */
export function duration(minutes) {
  const { hourUnit, minuteUnit } = STRINGS[lang];
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!m) return `${h}${hourUnit}`;
  return h ? `${h}${hourUnit} ${m}${minuteUnit}` : `${m}${minuteUnit}`;
}

/** 610 becomes "10:10", for narrow columns. */
export const hoursMinutes = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

export const festivalName = (id) => STRINGS[lang].festivals[id];
export const dayOffName = (off) => {
  if (off.half) return t(off.kind === 'sick' ? 'sickHalf' : 'vacationHalf');
  return off.festival ? festivalName(off.festival) : off.name || t(off.kind);
};

/** A whole day in one sentence, for screen readers. */
export function describeDay(d, today) {
  const day = fullDay(d.day);
  // Half a day off that hasn't come is planned, like any other day ahead.
  if (d.off && d.target && d.day > today) return t('dayHalfPlanned', { day, name: dayOffName(d.off), h: duration(d.target) });
  if (d.off && d.target) return t('dayHalfOff', { day, name: dayOffName(d.off), h: duration(d.worked), target: duration(d.target) });
  if (d.off && !d.worked) return t('dayOffLabel', { day, name: dayOffName(d.off) });
  if (d.off) return t('dayOffWorked', { day, name: dayOffName(d.off), h: duration(d.worked) });
  if (d.target && d.day > today) return t('dayPlanned', { day, h: duration(d.target) });
  if (d.target) return t('dayWorked', { day, h: duration(d.worked), target: duration(d.target) });
  if (d.plan && !d.off && !d.worked) return t('dayBefore', { day });
  return d.worked ? t('dayExtra', { day, h: duration(d.worked) }) : t('dayFree', { day });
}

/**
 * How a total compares with the plan. A finished period is over or under, a current one ahead or behind.
 * A month's free hours have already covered what they can of a shortfall.
 */
export function standing({ balance, free = 0, freeUsed = 0 }, finished) {
  if (!balance && freeUsed) return t(finished ? 'freeExact' : 'freeOnPlan', { used: duration(freeUsed), free: duration(free) });
  if (!balance) return t(finished ? 'exact' : 'onPlan');
  const key = finished ? ['over', 'under'] : ['ahead', 'behind'];
  const text = t(key[balance > 0 ? 0 : 1], { h: duration(Math.abs(balance)) });
  // Still behind with every free hour used.
  return balance < 0 && free ? t('afterFree', { text, free: duration(free) }) : text;
}
