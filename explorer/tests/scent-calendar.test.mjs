import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scentCalendar, scentCalendarHtml } from '../dist/scent-calendar.mjs';

// Synthetic journal only. December 2026: the 1st is a Tuesday, so a
// Monday-first grid leads with one blank.
const wear = (id, name, day, extra = {}) => ({
  id: `w-${id}`, recordId: id, catalogueId: null, name, brand: 'Example',
  when: `2026-12-${String(day).padStart(2, '0')}T09:00:00`,
  occasion: 'Work', weather: 'Cool', note: '', ...extra,
});
const journal = { version: 1, ratings: {}, entries: [
  wear('a', 'Alpha', 1), wear('b', 'Beta', 2), wear('a', 'Alpha', 3),
  wear('a', 'Alpha', 10, { compliments: 2 }),
  wear('c', 'Gamma', 10), wear('d', 'Delta', 10),
  wear('demo-x', 'Demo scent', 11),
  { id: 'bad', recordId: 'x', name: 'Broken', when: 'not-a-date' },
  { ...wear('e', 'November scent', 1), when: '2026-11-20T09:00:00' },
] };
const now = new Date('2026-12-14T12:00:00');

test('calendar grids the month Monday-first with honest blanks', () => {
  const cal = scentCalendar(journal, { now });
  assert.equal(cal.label, 'December 2026');
  assert.equal(cal.daysInMonth, 31);
  assert.equal(cal.elapsedDays, 14);
  assert.equal(cal.weeks[0][0], null);
  assert.equal(cal.weeks[0][1].date, '2026-12-01');
  assert.ok(cal.weeks.every(week => week.length === 7));
  const cells = cal.weeks.flat().filter(Boolean);
  assert.equal(cells.find(c => c.date === '2026-12-14').isToday, true);
  assert.equal(cells.find(c => c.date === '2026-12-15').isFuture, true);
  assert.deepEqual(cells.find(c => c.date === '2026-12-04').wears, []);
});

test('summary counts logged wears only, demo and broken rows excluded', () => {
  const { summary, canPrev, canNext } = scentCalendar(journal, { now });
  assert.equal(summary.wears, 6);
  assert.equal(summary.daysWithScent, 4);
  assert.equal(summary.scents, 4);
  assert.equal(summary.longestRun, 3);
  assert.deepEqual(summary.mostWorn, [{ name: 'Alpha', brand: 'Example', count: 3 }]);
  assert.equal(canPrev, true, 'November has a wear to go back to');
  assert.equal(canNext, false, 'no browsing into the future');
  const november = scentCalendar(journal, { now, year: 2026, month: 10 });
  assert.equal(november.summary.wears, 1);
  assert.equal(november.elapsedDays, 30);
  assert.equal(november.canPrev, false, 'earliest logged month is the floor');
  assert.equal(november.canNext, true);
  assert.equal(november.selected, '2026-11-20');
});

test('selection defaults to today and rejects future or foreign days', () => {
  assert.equal(scentCalendar(journal, { now }).selected, '2026-12-14');
  assert.equal(scentCalendar(journal, { now, selected: '2026-12-10' }).selectedWears.length, 3);
  assert.equal(scentCalendar(journal, { now, selected: '2026-12-20' }).selected, '2026-12-14');
  assert.equal(scentCalendar(journal, { now, selected: '2026-11-20' }).selected, '2026-12-14');
  assert.equal(scentCalendar({ entries: [] }, { now }).summary.wears, 0);
  assert.equal(scentCalendar(null, { now, year: 'x', month: 99 }).label, 'December 2026');
});

test('rendered calendar labels days for screen readers and escapes names', () => {
  const html = scentCalendarHtml(
    { entries: [wear('a', '<Alpha & Co>', 10, { compliments: 1 })] },
    { now, selected: '2026-12-10' });
  assert.match(html, /SCENT CALENDAR/);
  assert.match(html, /&lt;Alpha &amp; Co&gt;/);
  assert.doesNotMatch(html, /<Alpha/);
  assert.match(html, /aria-label="Thursday, 10 December 2026, 1 wear: &lt;Alpha &amp; Co&gt;"/);
  assert.match(html, /aria-label="Friday, 4 December 2026, no wear logged"/);
  assert.match(html, /data-cal-filter="2026-12-10"/);
  assert.match(html, /1 compliment</);
  assert.match(html, /blank day means nothing was recorded/);
  assert.match(html, /data-cal-nav="1" aria-label="Next month" disabled/);
});

test('journal loads the calendar lazily and offline precache covers it', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /import\('\.\/scent-calendar\.mjs'\)/, 'calendar is a lazy import');
  assert.doesNotMatch(app, /from '\.\/scent-calendar\.mjs'/,
    'calendar stays off the first-render payload');
  assert.match(app, /data-cal-day|calDay/, 'day taps are wired');
  const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'scent-calendar\.mjs'/, 'service worker precaches the calendar');
  const css = readFileSync(new URL('../dist/design.css', import.meta.url), 'utf8');
  const day = css.match(/\.cal-day \{([^}]*)\}/);
  assert.ok(day && /min-height:\s*(?:4[4-9]|[5-9]\d)px/.test(day[1]),
    'calendar days keep a 44px touch target');
});

test('a future-dated wear does not inflate the month summary', () => {
  const future = { version: 1, ratings: {}, entries: [
    wear('a', 'Alpha', 10),
    { ...wear('a', 'Alpha', 20), when: '2027-01-15T09:00:00' },
  ] };
  const dec = scentCalendar(future, { year: 2026, month: 11, now });
  assert.equal(dec.summary.wears, 1);
  const jan = scentCalendar(future, { year: 2027, month: 0, now });
  assert.deepEqual(jan.summary, { wears: 0, daysWithScent: 0, scents: 0, mostWorn: [], longestRun: 0 });
});

test('a malformed selected date falls back instead of rendering Invalid Date', () => {
  const cal = scentCalendar(journal, { year: 2026, month: 11, now, selected: '2026-12- 5' });
  assert.match(cal.selected, /^2026-12-\d{2}$/);
  assert.doesNotMatch(scentCalendarHtml(journal, { year: 2026, month: 11, now, selected: '2026-12- 5' }), /Invalid Date/);
});

test('a run crossing the month boundary is not chopped at the 1st', () => {
  const crossing = { version: 1, ratings: {}, entries: [
    { ...wear('a', 'Alpha', 30), when: '2026-01-30T09:00:00' },
    { ...wear('a', 'Alpha', 31), when: '2026-01-31T09:00:00' },
    { ...wear('a', 'Alpha', 1), when: '2026-02-01T09:00:00' },
    { ...wear('a', 'Alpha', 2), when: '2026-02-02T09:00:00' },
  ] };
  const febNow = new Date('2026-02-28T12:00:00');
  assert.equal(scentCalendar(crossing, { year: 2026, month: 1, now: febNow }).summary.longestRun, 4);
  assert.equal(scentCalendar(crossing, { year: 2026, month: 0, now: febNow }).summary.longestRun, 4);
});

test('a future month says so instead of reporting 0 of 0 days', () => {
  const html = scentCalendarHtml(journal, { year: 2027, month: 5, now });
  assert.match(html, /This month is still to come/);
  assert.doesNotMatch(html, /0 of 0 days/);
  assert.doesNotMatch(html, /No wear logged on/);
});

test('wears on a deleted and re-added bottle are one scent', () => {
  const j = { entries: [
    { id: 'a', recordId: 'gone', catalogueId: 'cat-a', name: 'Alpha', brand: 'Example', when: '2026-12-01T09:00:00' },
    { id: 'b', recordId: 'readded', catalogueId: 'cat-a', name: 'Alpha', brand: 'Example', when: '2026-12-02T09:00:00' },
  ] };
  const { summary } = scentCalendar(j, { now, year: 2026, month: 11 });
  assert.equal(summary.scents, 1);
  assert.deepEqual(summary.mostWorn, [{ name: 'Alpha', brand: 'Example', count: 2 }]);
});

test('wears filed under an old id count as the same scent', () => {
  const journal = { entries: [
    { id: '1', recordId: 'gone', catalogueId: 'old-a', name: 'A', brand: 'B', when: '2026-12-20T10:00:00' },
    { id: '2', recordId: 'r2', catalogueId: 'a', name: 'A', brand: 'B', when: '2026-12-21T10:00:00' },
  ] };
  const cal = scentCalendar(journal, { year: 2026, month: 11,
    now: new Date('2026-12-31T12:00:00'), catalogue: [{ id: 'a', aliases: ['old-a'] }] });
  assert.equal(cal.summary.scents, 1);
  assert.equal(cal.summary.mostWorn[0].count, 2);
});

test('a current id wins over an alias, junk figures stay unprinted, years stay sane', () => {
  const now = new Date(2027, 0, 1, 12);
  const entry = (when, catalogueId) => ({ when, name: catalogueId, brand: 'B', recordId: `r-${catalogueId}`, catalogueId, compliments: 10000, sprays: 5000, longevityHours: 999 });
  const journal = { entries: [entry('2026-12-01T10:00:00', 'x'), entry('2026-12-02T10:00:00', 'y')] };
  const catalogue = [{ id: 'x' }, { id: 'y', aliases: ['x'] }];
  const cal = scentCalendar(journal, { now, year: 2026, month: 11, catalogue });
  assert.equal(cal.summary.scents, 2);
  const html = scentCalendarHtml(journal, { now, year: 2026, month: 11, catalogue });
  assert.doesNotMatch(html, /10000 compliments|5000 sprays|999h/);
  assert.equal(scentCalendar({ entries: [] }, { now, year: -5, month: 0 }).label, 'January 2027');
});

test('a re-added manual scent is one scent in the month summary', () => {
  const readded = { version: 1, ratings: {}, entries: [
    wear('old-bottle', 'Alpha', 1), wear('new-bottle', 'alpha', 2),
    wear('other', 'Beta', 3),
  ] };
  const { summary } = scentCalendar(readded, { now });
  assert.equal(summary.scents, 2);
  assert.deepEqual(summary.mostWorn, [{ name: 'Alpha', brand: 'Example', count: 2 }]);
});
