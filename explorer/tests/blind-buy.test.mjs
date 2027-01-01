import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blindBuyCheck, blindBuySummary, blindBuyLevels, blindBuySectionHtml } from '../dist/blind-buy.mjs';

const scent = (id, over = {}) => ({
  id, name: id, brand: 'Brand', family: 'Woody', subfamily: '',
  topNotes: ['Bergamot'], middleNotes: ['Lavender'], baseNotes: ['Cedar', 'Musk'],
  seasons: ['Spring', 'Summer', 'Autumn'], occasions: ['Work', 'Casual', 'Evening', 'Formal', 'University'],
  weather: ['Cool'], vibes: [], longevity: 'Moderate', sillage: 'Moderate',
  intensity: 'Moderate', ...over,
});
const record = (catalogueId, over = {}) => ({
  id: `rec-${catalogueId}`, name: catalogueId, brand: 'Brand',
  catalogueId, productType: 'fragrance', ...over,
});
const journal = (ratings = {}, entries = []) => ({ version: 1, ratings, entries });

test('a thin record is honest instead of guessing', () => {
  const target = scent('target');
  const check = blindBuyCheck(target, { catalogue: [target] });
  assert.equal(check.level, 'unknown');
  assert.match(check.headline, /Not enough/);
  assert.match(check.summary, /Add a few bottles/);
  assert.equal(check.familiarShare, null);
});

test('familiar notes, family and versatility make a safer blind buy', () => {
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b', { topNotes: ['Lemon'], middleNotes: ['Iris'] });
  const target = scent('target', { topNotes: ['Bergamot'], middleNotes: ['Lavender'], baseNotes: ['Musk'] });
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({ 'rec-owned-a': 5 }),
  });
  assert.equal(check.level, 'lower');
  assert.equal(check.familiarShare, 100);
  assert.ok(check.signals.some(s => s.kind === 'for' && /notes you already reach for/.test(s.label)));
  assert.ok(check.signals.some(s => /dry-down you know/.test(s.label)));
  assert.equal(check.basis.owned, 2);
  assert.ok(check.closest.length >= 1);
});

test('new base notes and an unfamiliar family push towards sampling', () => {
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b', { topNotes: ['Lemon'] });
  const target = scent('target', {
    family: 'Leather', topNotes: ['Saffron'], middleNotes: ['Rose'],
    baseNotes: ['Oud', 'Leather'], seasons: ['Winter'], occasions: ['Evening'],
    intensity: 'Very Strong',
  });
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({ 'rec-owned-a': 5, 'rec-owned-b': 4 }),
  });
  assert.equal(check.level, 'higher');
  assert.ok(check.signals.some(s => /dry-down is the gamble/.test(s.label)));
  assert.ok(check.signals.some(s => /first leather scent/.test(s.label)));
  assert.ok(check.signals.some(s => /very strong trail/.test(s.label)));
});

test('your own verdict outranks the prediction, both ways', () => {
  const target = scent('target');
  const loved = blindBuyCheck(target, {
    catalogue: [target], verdicts: { target: { verdict: 'love', note: '' } },
  });
  assert.equal(loved.level, 'lower');
  assert.match(loved.headline, /tried it — and loved it/);
  const disliked = blindBuyCheck(target, {
    catalogue: [target], verdicts: { target: { verdict: 'dislike', note: '' } },
  });
  assert.equal(disliked.level, 'higher');
  assert.match(disliked.headline, /not for you/);
  const wanted = blindBuyCheck(target, {
    catalogue: [target], verdicts: { target: { verdict: 'want-to-try', note: '' } },
  });
  assert.equal(wanted.level, 'unknown');
  assert.ok(wanted.signals.some(s => s.kind === 'unknown' && /want to try/.test(s.label)));
});

test('notes from scents that missed count against, unless you also love them', () => {
  const missed = scent('missed', { baseNotes: ['Oud', 'Amber'] });
  const loved = scent('loved', { baseNotes: ['Cedar'] });
  const target = scent('target', { baseNotes: ['Oud', 'Amber'] });
  const check = blindBuyCheck(target, {
    catalogue: [missed, loved, target],
    verdicts: {
      missed: { verdict: 'dislike', note: '' },
      loved: { verdict: 'love', note: '' },
    },
  });
  assert.ok(check.signals.some(s => /missed for you/.test(s.label)));
  assert.equal(check.level, 'higher');
});

test('a near-duplicate of a bottle you own is flagged, not celebrated', () => {
  const twin = scent('twin');
  const other = scent('other', { topNotes: ['Lemon'], baseNotes: ['Vetiver'] });
  const target = scent('target');
  const check = blindBuyCheck(target, {
    catalogue: [twin, other, target],
    collection: [record('twin'), record('other')],
    journal: journal({ 'rec-twin': 5 }),
  });
  assert.ok(check.signals.some(s => /Very close to Brand twin/.test(s.label)));
  assert.equal(check.closest[0].id, 'twin');
  assert.ok(check.closest[0].overlap >= 75);
});

test('recorded price and target shape the stakes, never invent one', () => {
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b', { topNotes: ['Lemon'], middleNotes: ['Iris'] });
  const target = scent('target', { baseNotes: ['Musk'] });
  const base = {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({ 'rec-owned-a': 5 }),
  };
  const pricey = blindBuyCheck(target, { ...base, wishlistItem: { price: 240, targetPrice: null } });
  assert.ok(pricey.signals.some(s => /lot riding/.test(s.label)));
  const overTarget = blindBuyCheck(target, { ...base, wishlistItem: { price: 150, targetPrice: 100 } });
  assert.ok(overTarget.signals.some(s => /Above your target/.test(s.label)));
  const cheap = blindBuyCheck(target, { ...base, wishlistItem: { price: 45, targetPrice: null } });
  assert.ok(cheap.signals.some(s => /Low stakes/.test(s.label)));
  const unpriced = blindBuyCheck(target, base);
  assert.ok(!unpriced.signals.some(s => /£/.test(s.detail)));
});

test('owned and demo bottles are handled honestly', () => {
  const target = scent('target');
  const owned = blindBuyCheck(target, {
    catalogue: [target], collection: [record('target')],
  });
  assert.equal(owned.level, 'owned');
  // Demo records never count as taste evidence.
  const demoOnly = blindBuyCheck(target, {
    catalogue: [target, scent('demo-a'), scent('demo-b')],
    collection: [
      record('demo-a', { id: 'demo-1', demo: true }),
      record('demo-b', { id: 'demo-2', demo: true }),
    ],
  });
  assert.equal(demoOnly.level, 'unknown');
  assert.equal(demoOnly.basis.owned, 0);
});

test('canonical note synonyms count as familiar', () => {
  const ownedA = scent('owned-a', { baseNotes: ['Ambroxan'] });
  const ownedB = scent('owned-b', { baseNotes: ['Ambroxan', 'Musk'] });
  const target = scent('target', { baseNotes: ['Ambrox'] });
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
  });
  assert.equal(check.familiarShare, 100);
});

test('a profile without notes says what it cannot judge', () => {
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b');
  const target = scent('target', { topNotes: [], middleNotes: [], baseNotes: [] });
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
  });
  assert.ok(check.signals.some(s => /No verified notes/.test(s.label)));
  assert.equal(check.familiarShare, null);
});

test('wishlist triage counts only judged entries', () => {
  assert.deepEqual(
    blindBuySummary([{ level: 'lower' }, { level: 'higher' }, { level: 'higher' }, null, { level: 'nope' }]),
    { lower: 1, medium: 0, higher: 2, unknown: 0, owned: 0, total: 3 });
  assert.deepEqual(blindBuySummary(), { lower: 0, medium: 0, higher: 0, unknown: 0, owned: 0, total: 0 });
  for (const level of ['lower', 'medium', 'higher', 'unknown', 'owned']) {
    assert.ok(blindBuyLevels[level], `${level} has a label`);
  }
});

test('the advisor loads lazily, is precached, and renders in both places', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../dist/design.css', import.meta.url), 'utf8');
  assert.match(app, /import\('\.\/blind-buy\.mjs'\)/, 'loaded on first use, off the first paint');
  assert.doesNotMatch(app, /from '\.\/blind-buy\.mjs'/, 'not a static import');
  assert.match(sw, /'blind-buy\.mjs'/, 'precached for offline use');
  assert.match(app, /data-blind-buy/, 'wishlist cards carry the check');
  assert.match(app, /blind-buy-slot/, 'the profile carries a slot for the check');
  const mod = readFileSync(new URL('../dist/blind-buy.mjs', import.meta.url), 'utf8');
  assert.match(mod, /blind-buy-section/, 'the lazy module renders the full reasoning');
  for (const selector of ['.blind-buy', '.blind-buy-pill', '.blind-buy-meter', '.blind-buy-signals li']) {
    assert.ok(css.includes(selector), `${selector} is styled`);
  }
  const pill = css.match(/\.blind-buy-pill\{([^}]*)\}/);
  assert.match(pill[1], /min-height:\s*44px/, 'the wishlist pill keeps a 44px target');
  assert.doesNotMatch(css, /\.blind-buy,\.blind-buy-meter/, 'mobile rules never shrink the section itself');
  assert.match(css, /@media \(max-width:600px\)\{\n\.blind-buy,\.blind-buy-strip\{padding:var\(--space-4\)\}/,
    'the section keeps card padding on mobile');
});

test('the profile section escapes everything it interpolates', () => {
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = blindBuySectionHtml({
    level: 'higher', headline: '<script>alert(1)</script>', summary: 'A & B',
    signals: [{ kind: 'against', label: '<b>x</b>', detail: 'y' }],
    closest: [{ id: 'a"b', brand: '<i>Brand</i>', name: 'Name', relation: 'You own it', sharedNotes: ['Musk'] }],
    basis: { owned: 1, verdicts: 0, wears: 2 },
  }, esc);
  assert.doesNotMatch(html, /<script>|<b>x<\/b>|<i>Brand/);
  assert.match(html, /blind-buy-higher/);
  assert.match(html, /1 bottle you own, 0 verdicts and 2 logged wears/);
  assert.equal((html.match(/class="on"/g) || []).length, 3, 'higher risk fills the meter');
});

test('no listed base notes is unknown, not a familiar dry-down', () => {
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b');
  const target = scent('target', { baseNotes: [] });
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal(),
  });
  assert.ok(!check.signals.some(s => /dry-down you know/.test(s.label)));
  assert.ok(check.signals.some(s => s.kind === 'unknown' && /No dry-down listed/.test(s.label)));
});

test('a non-fragrance record does not make the scent already yours', () => {
  const target = scent('target');
  const check = blindBuyCheck(target, {
    catalogue: [target],
    collection: [record('target', { productType: 'shower-gel' })],
    journal: journal(),
  });
  assert.notEqual(check.level, 'owned');
});

test('a recorded price of zero is not at target', () => {
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b');
  const target = scent('target');
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal(),
    wishlistItem: { price: 0, targetPrice: 50 },
  });
  assert.ok(!check.signals.some(s => /target price|Low stakes/.test(s.label)));
  assert.ok(!JSON.stringify(check.signals).includes('£0.00'));
});

test('an Amber shelf is home territory for an Oriental profile', () => {
  const ownedA = scent('owned-a', { family: 'Amber' });
  const ownedB = scent('owned-b', { family: 'Amber', topNotes: ['Lemon'] });
  const target = scent('target', { family: 'Oriental' });
  const check = blindBuyCheck(target, {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({ 'rec-owned-a': 5, 'rec-owned-b': 4 }),
  });
  assert.ok(check.signals.some(s => /Amber is home territory/.test(s.label)));
  assert.ok(!check.signals.some(s => /first oriental scent/i.test(s.label)));
});

test('a rating stored on the catalogue profile still counts', () => {
  const owned = scent('owned-a');
  const target = scent('target');
  // 1 star under the profile id, not the bottle record id: the scent
  // belongs on the negative side, not positive as "on your shelf".
  const check = blindBuyCheck(target, {
    catalogue: [owned, target],
    collection: [record('owned-a')],
    journal: journal({ 'owned-a': 1 }),
  });
  assert.equal(check.basis.negative, 1);
  assert.equal(check.basis.positive, 0);
  // An out-of-range rating is no rating, never extra weight.
  const junk = blindBuyCheck(target, {
    catalogue: [owned, target],
    collection: [record('owned-a')],
    journal: journal({ 'rec-owned-a': 9 }),
  });
  assert.equal(junk.basis.positive, 1);
  assert.equal(junk.basis.negative, 0);
});

test('a junk rating cannot hide a real low rating, and demo wears are not evidence', () => {
  const target = scent('target');
  const catalogue = [target, scent('owned-a'), scent('owned-b')];
  const check = blindBuyCheck(target, {
    catalogue,
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({ 'rec-owned-a': 9, 'owned-a': 1 }, [
      { recordId: 'demo-x', catalogueId: 'owned-a', when: '2026-12-01T10:00:00' },
      { recordId: 'demo-x', catalogueId: 'owned-b', when: '2026-12-02T10:00:00' },
    ]),
    verdicts: { 'owned-a': { verdict: 'banana' } },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.equal(check.basis.negative, 1);
  assert.equal(check.basis.wears, 0);
  assert.equal(check.basis.verdicts, 0);
  assert.ok(!check.closest.some(row => row.id === 'owned-a'));
});

test('a verdict or wear filed under an old id still counts for the scent', () => {
  const target = scent('target', { aliases: ['old-target'] });
  const catalogue = [target, scent('owned-a', { aliases: ['old-owned-a'] }), scent('owned-b')];
  const check = blindBuyCheck(target, {
    catalogue,
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({}, Array.from({ length: 5 }, (_, i) => ({
      recordId: 'gone', catalogueId: 'old-owned-a', when: `2026-12-0${i + 1}T10:00:00`,
    }))),
    verdicts: { 'old-target': { verdict: 'dislike' } },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.equal(check.headline, 'You already know: not for you.');
  assert.equal(check.basis.wears, 5);
  assert.ok(check.closest.some(row => row.id === 'owned-a' && row.relation === 'Worn 5 times'));
});

test('repeated season tags do not widen the wearing window', () => {
  const target = scent('target', { seasons: ['Summer', 'summer', 'Summer'] });
  const check = blindBuyCheck(target, {
    catalogue: [target, scent('owned-a'), scent('owned-b')],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal(),
  });
  const narrow = check.signals.find(s => s.label === 'A narrow window');
  assert.ok(narrow);
  assert.match(narrow.detail, /summer only/);
  assert.ok(!check.signals.some(s => s.label === 'Easy to reach for'));
});

test('old-id ratings count, occasion spellings merge, estimates are labelled', () => {
  const owned = scent('owned', { aliases: ['old-owned'] });
  const check = blindBuyCheck(scent('target'), {
    catalogue: [scent('target'), owned], collection: [record('owned')],
    journal: journal({ 'old-owned': 1 }), verdicts: {},
  });
  assert.equal(check.basis.negative, 1);
  assert.equal(check.basis.positive, 0);
  const dupes = blindBuyCheck(
    scent('target', { occasions: ['Work', 'work', 'WORK', 'Casual', 'casual'], intensity: 'Very Strong', estimated: ['occasions', 'seasons', 'intensity'] }),
    { catalogue: [], collection: [], journal: journal(), verdicts: {} });
  const details = dupes.signals.map(signal => signal.detail).join(' ');
  assert.doesNotMatch(details, /5 kinds of day/);
  assert.match(details, /strength rating is estimated/);
  const easy = blindBuyCheck(scent('target', { estimated: ['seasons'] }),
    { catalogue: [], collection: [], journal: journal(), verdicts: {} });
  assert.match(easy.signals.map(signal => signal.detail).join(' '), /wearing guidance estimated/);
});

test('the basis counts every bottle owned, linked or not', () => {
  // The basis line says "N bottles you own": a manually added bottle
  // with no catalogue link was counted as no bottle at all.
  const target = scent('target');
  const check = blindBuyCheck(target, {
    catalogue: [target, scent('owned-a')],
    collection: [record('owned-a'),
      { id: 'manual-1', name: 'Manual', brand: 'X', productType: 'fragrance' },
      { id: 'manual-2', name: 'Unlinked', brand: 'Y', catalogueId: 'nope', productType: 'fragrance' },
      { id: 'spray-1', name: 'Spray', brand: 'Z', productType: 'body_spray' }],
    journal: journal(),
  });
  assert.equal(check.basis.owned, 3);
});

test('wears split across record and catalogue ids add up', () => {
  // Three wears logged against the bottle and three against its
  // catalogue profile are six wears of the scent, not three.
  const target = scent('target');
  const entries = [
    ...Array.from({ length: 3 }, (_, i) => ({ recordId: 'rec-owned-a', catalogueId: null, when: `2026-12-0${i + 1}T10:00:00` })),
    ...Array.from({ length: 3 }, (_, i) => ({ recordId: 'gone', catalogueId: 'owned-a', when: `2026-12-0${i + 4}T10:00:00` })),
  ];
  const check = blindBuyCheck(target, {
    catalogue: [target, scent('owned-a'), scent('owned-b')],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({}, entries),
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.ok(check.closest.some(row => row.id === 'owned-a' && row.relation === 'Worn 6 times'),
    JSON.stringify(check.closest));
});

test('wears and a rating of the scent itself are direct evidence', () => {
  // A finished bottle you wore ten times is not a blind buy, however
  // thin the rest of the record: the check once said "not enough of
  // your taste on record" over ten logged wears of this very scent,
  // and a 5-star rating filed on the profile counted for nothing.
  const target = scent('target', { aliases: ['old-target'] });
  const entries = Array.from({ length: 10 }, (_, i) => ({
    recordId: 'gone', catalogueId: i ? 'target' : 'old-target',
    when: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00`,
  }));
  const worn = blindBuyCheck(target, {
    catalogue: [target], journal: journal({}, entries),
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.notEqual(worn.level, 'unknown');
  assert.match(worn.headline, /not really blind/);
  assert.ok(worn.signals.some(s => s.kind === 'for' && /worn it 10 times/i.test(s.label)),
    JSON.stringify(worn.signals));
  const rated = blindBuyCheck(target, {
    catalogue: [target], journal: journal({ 'old-target': 5 }),
  });
  assert.equal(rated.level, 'lower');
  assert.ok(rated.signals.some(s => /rated it 5/i.test(s.label)));
  const panned = blindBuyCheck(target, {
    catalogue: [target], journal: journal({ target: 1 }),
  });
  assert.equal(panned.level, 'higher');
  // A decisive verdict already says it; wears must not argue back.
  const disliked = blindBuyCheck(target, {
    catalogue: [target], journal: journal({}, entries),
    verdicts: { target: { verdict: 'dislike' } },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.equal(disliked.level, 'higher');
  assert.ok(!disliked.signals.some(s => /worn it/i.test(s.label)));
});

test('a price at your target is at your target, however large', () => {
  // £200 against a £210 target read as "a lot riding on one bottle"
  // and never as the target met: the high-price branches ran before
  // the target branch, so past £120 the target was ignored. And £55
  // against a £50 target read as "low stakes" for being under £60.
  const ownedA = scent('owned-a');
  const ownedB = scent('owned-b', { topNotes: ['Lemon'] });
  const target = scent('target', { baseNotes: ['Musk'] });
  const base = {
    catalogue: [ownedA, ownedB, target],
    collection: [record('owned-a'), record('owned-b')],
    journal: journal({ 'rec-owned-a': 5 }),
  };
  const atTarget = blindBuyCheck(target, { ...base, wishlistItem: { price: 200, targetPrice: 210 } });
  assert.ok(atTarget.signals.some(s => /At your target price/.test(s.label)),
    JSON.stringify(atTarget.signals.map(s => s.label)));
  assert.ok(!atTarget.signals.some(s => /lot riding|throwaway/.test(s.label)));
  const justOver = blindBuyCheck(target, { ...base, wishlistItem: { price: 55, targetPrice: 50 } });
  assert.ok(!justOver.signals.some(s => /Low stakes/.test(s.label)));
});

test('the basis counts only evidence that shaped the check', () => {
  // Seven wears of an unlinked manual scent and a "want to try" on
  // another bottle shaped nothing, yet the basis line claimed the
  // check was worked out from 1 verdict and 7 wears.
  const target = scent('target');
  const other = scent('other', { topNotes: ['Lemon'] });
  const entries = Array.from({ length: 7 }, (_, i) => ({
    recordId: 'manual', catalogueId: null,
    when: `2026-12-0${i + 1}T10:00:00`,
  }));
  const check = blindBuyCheck(target, {
    catalogue: [target, other],
    collection: [record('other')],
    journal: journal({}, entries),
    verdicts: { other: { verdict: 'want-to-try' } },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.equal(check.basis.wears, 0);
  assert.equal(check.basis.verdicts, 0);
  // Evidence that does shape it still counts: wears of an owned
  // scent, a decisive verdict, and a want-to-try on the target.
  const shaped = blindBuyCheck(target, {
    catalogue: [target, other],
    collection: [record('other')],
    journal: journal({}, entries.map(e => ({ ...e, recordId: 'rec-other', catalogueId: 'other' }))),
    verdicts: { other: { verdict: 'love' }, target: { verdict: 'want-to-try' } },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.equal(shaped.basis.wears, 7);
  assert.equal(shaped.basis.verdicts, 2);
});

test('a verdict pair under old and current ids counts once in the basis', () => {
  const other = scent('other', { aliases: ['old-other'] });
  const target = scent('target');
  const check = blindBuyCheck(target, {
    catalogue: [other, target],
    verdicts: { 'old-other': { verdict: 'love' }, other: { verdict: 'meh' } },
  });
  assert.equal(check.basis.verdicts, 1);
  assert.equal(check.basis.positive, 0, 'the current call wins over the old one');
  assert.equal(check.basis.negative, 1);
});
