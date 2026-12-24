import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FESTIVALS } from '../app/js/daysoff.js';
import { STRINGS } from '../app/js/strings.js';
import {
  countDays, countWorkdays, dateRange, describeDay, duration, fullDay, setLanguage, standing, timeOfDay,
} from '../app/js/words.js';

const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();

test('English and Arabic have the same texts and placeholders', () => {
  assert.deepEqual(Object.keys(STRINGS.ar).sort(), Object.keys(STRINGS.en).sort());
  for (const [key, text] of Object.entries(STRINGS.en)) {
    if (typeof text !== 'string') continue;
    assert.deepEqual(placeholders(STRINGS.ar[key]), placeholders(text), key);
  }
});

test('every festival has a name in both languages', () => {
  const ids = FESTIVALS.map((f) => f.id).sort();
  assert.deepEqual(Object.keys(STRINGS.en.festivals).sort(), ids);
  assert.deepEqual(Object.keys(STRINGS.ar.festivals).sort(), ids);
});

const plain = (text) => text.replace(/[   ]/g, ' ').replace(/[‎‏]/g, '');

test('English texts', () => {
  setLanguage('en', 'en-GB');
  assert.equal(plain(duration(610)), '10h 10m');
  assert.equal(plain(duration(600)), '10h');
  assert.equal(plain(duration(45)), '45m');
  assert.equal(plain(duration(0)), '0h');
  assert.equal(timeOfDay(9 * 60 + 5), '09:05');
  assert.equal(timeOfDay(25 * 60), '01:00');
  assert.equal(timeOfDay(0), '00:00');
  assert.equal(plain(dateRange('2026-12-06', '2026-12-12', 2026)), '6 – 12 December');
  assert.equal(dateRange('2027-01-01', '2027-01-01', 2026), '1 January 2027');
  assert.equal(countDays(1), '1 day');
  assert.equal(plain(standing({ balance: -90 }, false)), '1h 30m behind plan');
  assert.equal(plain(standing({ balance: 60 }, true)), '1h over plan');
});

test('times follow a device set to 12 hours', () => {
  setLanguage('en', 'en-US');
  assert.equal(plain(timeOfDay(17 * 60 + 40)), '5:40 PM');
  assert.equal(plain(timeOfDay(0)), '12:00 AM');
});

test('Arabic texts use Latin digits and Levantine month names', () => {
  setLanguage('ar', 'en-GB');
  assert.equal(plain(duration(610)), '10 س 10 د');
  assert.match(plain(fullDay('2026-12-10')), /الخميس.*10 كانون الأول/);
  assert.equal(countDays(2), 'يومين');
  assert.equal(countDays(3), '3 أيام');
  assert.equal(countDays(11), '11 يومًا');
});

test('Arabic month names are those of the country in the device’s languages, always in our calendar and with Latin digits', () => {
  const decemberIn = (...languages) => {
    setLanguage('ar', languages[0], languages);
    return plain(fullDay('2026-12-10'));
  };
  for (const country of ['EG', 'SA', 'AE', 'KW', 'YE']) assert.match(decemberIn(`ar-${country}`), /الخميس.*10 ديسمبر/, country);
  for (const country of ['SY', 'LB', 'JO', 'IQ', 'PS']) assert.match(decemberIn(`ar-${country}`), /الخميس.*10 كانون الأول/, country);
  assert.match(decemberIn('en-US', 'en', 'ar-EG'), /10 ديسمبر/, 'a second language');
  for (const none of ['ar', 'en-GB', 'ar-001']) assert.match(decemberIn(none), /10 كانون الأول/, none);
  assert.match(decemberIn('fr-FR', 'ar', 'ar-sa'), /10 ديسمبر/, 'small letters');
  assert.match(plain(dateRange('2027-01-01', '2027-01-03', 2026)), /1.*3 يناير 2027/);
});

test('how a total compares with the plan reads naturally in both languages', () => {
  setLanguage('en', 'en-GB');
  assert.equal(plain(standing({ balance: -3710, free: 240, freeUsed: 240 }, false)), '61h 50m behind plan, after 4h of free hours');
  setLanguage('ar', 'en-GB');
  assert.equal(plain(standing({ balance: 10 }, false)), 'متقدم على الخطة بمقدار 10 د');
  assert.equal(plain(standing({ balance: -90 }, false)), 'متأخر عن الخطة بمقدار 1 س 30 د');
  assert.equal(plain(standing({ balance: -90, free: 240, freeUsed: 240 }, false)), 'متأخر عن الخطة بمقدار 1 س 30 د، بعد ساعاتك الحرة (4 س)');
});

test('a list, a page and a kind of day off each have a name of their own', () => {
  const { en, ar } = STRINGS;
  // The page's texts call every day off عطلة, so the days an office is closed need another name.
  assert.ok(!ar.addDaysOff.endsWith(ar.holiday), ar.holiday);
  assert.ok(ar.kindNote.includes(`«${ar.holiday}»`));
  assert.ok(en.kindNote.includes(en.holiday));
  // The office's holidays are never called festivals, because no list has that name.
  for (const key of ['shareNote', 'linkNote']) {
    assert.match(en[key], /holidays your office takes/, key);
    assert.doesNotMatch(en[key], /festival/i, key);
    assert.ok(ar[key].includes(ar.officeHolidays), key);
    assert.doesNotMatch(ar[key], /الأعياد/, key);
  }
  assert.match(en.usualDates, /worked.out/);
});

test('the guide uses the names the app shows, and tells Arabic readers the essentials too', () => {
  const guide = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const [english, arabic] = guide.split('## بالعربية');
  const texts = Object.values(STRINGS.ar);
  // «ابدأ» is the Start menu of Windows.
  const quoted = [...arabic.matchAll(/«([^»]+)»/g)].map(([, text]) => text).filter((text) => text !== 'ابدأ');
  assert.deepEqual(quoted.filter((text) => !texts.includes(text)), []);
  for (const key of ['exportMonth', 'language', 'daysOff', 'installTitle', 'guide']) assert.ok(quoted.includes(STRINGS.ar[key]), key);
  assert.match(arabic, /12 ساعة/);
  assert.match(arabic, /لا تنتقل بياناتك بين الأجهزة/);
  assert.match(english, /\(holiday, vacation or sick\)/);
  // Only the parts about team.json, which has a setting with that name, speak of festivals.
  assert.doesNotMatch(english.split('### Your own copy of TeamTime')[0], /festival/i);
});

test('every kind of day is described in words, for people who can’t see its building or its bar', () => {
  setLanguage('en', 'en-GB');
  const today = '2026-12-17';
  const d = (changes) => plain(describeDay({ day: '2026-12-16', worked: 0, plan: 480, target: 480, off: null, running: null, ...changes }, today));
  assert.equal(d({ worked: 450 }), 'Wednesday 16 December: 7h 30m of 8h');
  assert.equal(d({ day: '2026-12-20' }), 'Sunday 20 December: 8h planned');
  assert.equal(d({ target: 0 }), 'Wednesday 16 December: before you started');
  assert.equal(d({ plan: 0, target: 0 }), 'Wednesday 16 December: no work planned');
  assert.equal(d({ plan: 0, target: 0, worked: 120 }), 'Wednesday 16 December: 2h, no work planned');
  assert.equal(d({ target: 0, off: { kind: 'sick' } }), 'Wednesday 16 December: Sick day');
  // Someone who worked on a day off hears both.
  assert.equal(d({ target: 0, off: { kind: 'sick' }, worked: 540 }), 'Wednesday 16 December: Sick day, 9h');
  assert.equal(d({ plan: 0, target: 0, off: { kind: 'holiday', festival: 'christmas' }, worked: 120 }), 'Wednesday 16 December: Christmas, 2h');
  assert.equal(d({ target: 240, worked: 120, off: { kind: 'sick', half: true } }), 'Wednesday 16 December: Half sick day, 2h of 4h');
  assert.equal(countWorkdays(1), '1 workday');
  assert.equal(countWorkdays(8), '8 workdays');
});

test('half a day off that is still to come is planned, not worked, for those who hear the page too', () => {
  const half = { day: '2026-12-19', worked: 0, plan: 300, target: 150, off: { kind: 'vacation', half: true }, running: null };
  setLanguage('en', 'en-GB');
  assert.equal(plain(describeDay(half, '2026-12-17')), 'Saturday 19 December: Half-day vacation, 2h 30m planned');
  assert.equal(plain(describeDay(half, '2026-12-19')), 'Saturday 19 December: Half-day vacation, 0h of 2h 30m', 'today has begun');
  setLanguage('ar', 'en-GB');
  assert.match(plain(describeDay(half, '2026-12-17')), /^السبت.*19 كانون الأول: إجازة لنصف يوم، المخطط 2 س 30 د$/);
});
