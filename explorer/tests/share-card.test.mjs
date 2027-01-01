import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShareCard, buildSotdCard, buildWrappedCard, drawShareCard, drawSotdCard, drawWrappedCard, shareCardFileName, shareCardSize, shareCardText, sotdCardFileName, sotdCardText, wrappedCardFileName, wrappedCardText } from '../dist/share-card.mjs';

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand', family: 'Woody', subfamily: '',
  topNotes: [], middleNotes: [], baseNotes: [], seasons: [], vibes: [], ...over,
});
const record = (catalogueId, over = {}) => ({
  id: `rec-${catalogueId}`, catalogueId, name: catalogueId, brand: 'Brand', productType: 'fragrance', ...over,
});
const wear = (recordId, catalogueId, over = {}) => ({
  id: `wear-${recordId}-${Math.random()}`, recordId, catalogueId, name: catalogueId, brand: 'Brand',
  when: '2026-12-01T09:00:00.000Z', occasion: 'Work', weather: 'Cool', note: 'private journal note', ...over,
});

const catalogue = [
  profile({ id: 'woody', name: 'Woody One', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] }),
  profile({ id: 'citrus', name: 'Citrus One', family: 'Citrus', seasons: ['Summer'], topNotes: ['Bergamot'] }),
];
const input = () => ({
  catalogue,
  collection: [record('woody'), record('citrus')],
  journal: {
    ratings: { 'rec-woody': 5 },
    entries: [wear('rec-woody', 'woody'), wear('rec-woody', 'woody', { when: '2026-12-02T09:00:00.000Z' }), wear('rec-citrus', 'citrus')],
  },
  wishlist: [],
});

test('share card is deterministic and summarises collection, journal and taste', () => {
  const card = buildShareCard(input());
  assert.deepEqual(buildShareCard(input()), card);
  assert.equal(card.hasData, true);
  assert.deepEqual(card.stats.map(stat => stat.value), ['2', '3', '2']);
  assert.equal(card.topNotes[0].label, 'Cedar');
  assert.equal(card.topFamilies[0].label, 'Woody');
  assert.deepEqual(card.topWorn[0], { label: 'woody', detail: 'Brand · 2 wears' });
  assert.match(shareCardText(card), /What my shelf says — Sillage/);
  assert.match(shareCardText(card), /2 bottles owned · 3 wears logged/);
});

test('demo wardrobe bottles, wears and ratings never reach the share card', () => {
  const withDemo = input();
  withDemo.collection.push(record('citrus', { id: 'demo-citrus', demo: true, name: 'Demo Bottle' }));
  withDemo.journal.entries.push(wear('demo-citrus', 'citrus', { name: 'Demo Bottle' }));
  withDemo.journal.ratings['demo-citrus'] = 5;
  assert.deepEqual(buildShareCard(withDemo), buildShareCard(input()));
});

test('share card carries no identifiers, dates, places or journal notes', () => {
  const serialised = JSON.stringify(buildShareCard(input()));
  for (const forbidden of ['rec-woody', 'wear-', '2026-12', 'private journal note', 'Work', '@']) {
    assert(!serialised.includes(forbidden), `share card leaked ${forbidden}`);
  }
});

test('an empty shelf produces an honest empty card, not invented stats', () => {
  const card = buildShareCard({});
  assert.equal(card.hasData, false);
  assert.deepEqual(card.topNotes, []);
  assert.deepEqual(card.topWorn, []);
  assert.match(shareCardText(card), /still growing/);
  assert.equal(buildShareCard({ collection: [record('woody', { id: 'demo-woody', demo: true })] }).hasData, false);
});

test('drawing the card paints the model onto a 1080x1350 canvas', () => {
  const texts = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '', lineWidth: 0, textBaseline: '',
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText: text => ({ width: text.length * 10 }),
    fillText: text => texts.push(text),
  };
  const size = drawShareCard(ctx, buildShareCard(input()));
  assert.deepEqual(size, shareCardSize);
  assert.deepEqual(shareCardSize, { width: 1080, height: 1350 });
  assert(texts.includes('SILLAGE'));
  assert(texts.includes('What my shelf says'));
  assert(texts.includes('Cedar'));
  assert(texts.some(text => text.includes('Made on my device')));
  assert.equal(shareCardFileName, 'sillage-taste-card.png');
});

const sotdInput = (over = {}) => ({
  catalogue,
  entry: wear('rec-woody', 'woody'),
  record: record('woody'),
  journal: input().journal,
  ...over,
});

test('scent of the day card carries name, brand, notes, rating and wear context', () => {
  const card = buildSotdCard(sotdInput());
  assert.equal(card.hasData, true);
  assert.equal(card.kind, 'sotd');
  assert.equal(card.title, 'Scent of the day');
  assert.equal(card.name, 'woody');
  assert.equal(card.scentBrand, 'Brand');
  assert.deepEqual(card.notes, ['Cedar']);
  assert.equal(card.rating, 5);
  assert.equal(card.occasion, 'Work');
  assert.equal(card.weather, 'Cool');
  assert.equal(card.photo, null);
  assert.equal(card.dateLabel, null);
  assert.match(sotdCardText(card), /Scent of the day — Brand woody/);
  assert.match(sotdCardText(card), /My rating 5 \/ 5 · Work · Cool/);
  assert.equal(sotdCardFileName, 'sillage-scent-of-the-day.png');
});

test('scent of the day card leaks no journal note, id or date unless a label is passed', () => {
  const serialised = JSON.stringify(buildSotdCard(sotdInput()));
  for (const forbidden of ['rec-woody', 'wear-', '2026-12', 'private journal note', '@']) {
    assert(!serialised.includes(forbidden), `sotd card leaked ${forbidden}`);
  }
  assert.equal(buildSotdCard(sotdInput({ dateLabel: 'Monday 28 December' })).dateLabel, 'Monday 28 December');
  assert.match(sotdCardText(buildSotdCard(sotdInput({ dateLabel: 'Monday 28 December' }))), /Monday 28 December/);
  const unrecorded = buildSotdCard(sotdInput({ entry: wear('rec-woody', 'woody', { weather: 'Not recorded', occasion: '' }) }));
  assert.equal(unrecorded.weather, '');
  assert.equal(unrecorded.occasion, '');
});

test('scent of the day photo needs a verified url, a credit and a recorded licence', () => {
  const photo = { path: 'assets/bottles/woody.jpg', credit: 'Brand / Retailer', licence: 'CC BY-SA 4.0' };
  assert.deepEqual(buildSotdCard(sotdInput({ photo })).photo,
    { url: 'assets/bottles/woody.jpg', credit: 'Brand / Retailer', licence: 'CC BY-SA 4.0' });
  assert.equal(buildSotdCard(sotdInput({
    photo: { path: 'assets/bottles/woody.jpg', url: 'https://example.test/woody.jpg', credit: 'Brand', licence: 'CC BY 4.0' },
  })).photo.url, 'assets/bottles/woody.jpg');
  assert.deepEqual(buildSotdCard(sotdInput({
    photoUrl: 'https://example.test/woody.jpg', photoCredit: 'Brand', photoLicence: 'CC BY 4.0',
  })).photo, { url: 'https://example.test/woody.jpg', credit: 'Brand', licence: 'CC BY 4.0' });
  assert.equal(buildSotdCard(sotdInput({ photo: { path: 'assets/bottles/woody.jpg' } })).photo, null);
  assert.equal(buildSotdCard(sotdInput({ photo: { credit: 'Brand', licence: 'CC BY 4.0' } })).photo, null);
  // A legacy photo with a credit but no recorded licence is not
  // redistributed on a share card.
  assert.equal(buildSotdCard(sotdInput({
    photo: { path: 'assets/bottles/woody.jpg', credit: 'Brand / Retailer' },
  })).photo, null);
  assert.equal(buildSotdCard(sotdInput({ photoUrl: 'https://example.test/woody.jpg' })).photo, null);
  assert.equal(buildSotdCard(sotdInput({ photoCredit: 'Brand', photoLicence: 'CC BY 4.0' })).photo, null);
  assert.equal(buildSotdCard(sotdInput({ photoUrl: 'https://example.test/woody.jpg', photoCredit: 'Brand' })).photo, null);
  assert.equal(buildSotdCard(sotdInput({ photo: { ...photo, verified: false } })).photo, null);
  assert.equal(buildSotdCard(sotdInput({
    photoUrl: 'javascript:alert(1)', photoCredit: 'Brand', photoLicence: 'CC BY 4.0',
  })).photo, null);
  assert.match(sotdCardText(buildSotdCard(sotdInput({ photo }))),
    /Photo: Brand \/ Retailer \(CC BY-SA 4\.0\)/);
});

test('demo wears never become a scent of the day card', () => {
  assert.equal(buildSotdCard(sotdInput({
    entry: wear('demo-woody', 'woody'), record: record('woody', { id: 'demo-woody', demo: true }),
  })).hasData, false);
  assert.equal(buildSotdCard({}).hasData, false);
  assert.match(sotdCardText(buildSotdCard({})), /No scent of the day/);
  // A record alone still works, for sharing straight after logging a wear.
  const fromRecord = buildSotdCard({ catalogue, record: record('citrus'), journal: input().journal });
  assert.equal(fromRecord.name, 'citrus');
  assert.deepEqual(fromRecord.notes, ['Bergamot']);
  assert.equal(fromRecord.rating, null);
});

test('wrapped card counts wears, distinct scents, most worn and top notes', () => {
  const card = buildWrappedCard(input());
  assert.equal(card.hasData, true);
  assert.equal(card.kind, 'wrapped');
  assert.equal(card.title, 'My fragrance wrapped');
  assert.deepEqual(card.stats.map(stat => stat.value), ['3', '2', '2']);
  assert.deepEqual(card.mostWorn[0], { label: 'woody', detail: 'Brand · 2 wears' });
  assert.deepEqual(card.topNotes[0], { label: 'Cedar', detail: '2 wears' });
  assert.match(wrappedCardText(card), /My fragrance wrapped — Sillage/);
  assert.match(wrappedCardText(card), /3 wears logged · 2 scents worn/);
  assert.equal(wrappedCardFileName, 'sillage-wrapped.png');
  assert.equal(buildWrappedCard({ ...input(), label: 'My 2026 wrapped' }).title, 'My 2026 wrapped');
});

test('wrapped card strips demo wears and carries no notes, ids or dates', () => {
  const withDemo = input();
  withDemo.collection.push(record('citrus', { id: 'demo-citrus', demo: true, name: 'Demo Bottle' }));
  withDemo.journal.entries.push(wear('demo-citrus', 'citrus', { name: 'Demo Bottle' }));
  withDemo.journal.ratings['demo-citrus'] = 5;
  assert.deepEqual(buildWrappedCard(withDemo), buildWrappedCard(input()));
  const serialised = JSON.stringify(buildWrappedCard(input()));
  for (const forbidden of ['rec-woody', 'wear-', '2026-12', 'private journal note', 'Work', '@']) {
    assert(!serialised.includes(forbidden), `wrapped card leaked ${forbidden}`);
  }
  const empty = buildWrappedCard({});
  assert.equal(empty.hasData, false);
  assert.deepEqual(empty.mostWorn, []);
  assert.match(wrappedCardText(empty), /still growing/);
});

test('drawing scent of the day and wrapped cards paints their models', () => {
  const fakeCtx = () => {
    const texts = [], images = [];
    return {
      texts, images, fillStyle: '', strokeStyle: '', font: '', lineWidth: 0, textBaseline: '',
      fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
      measureText: text => ({ width: text.length * 10 }),
      fillText: text => texts.push(text),
      drawImage: (...args) => images.push(args),
    };
  };
  const sotdCtx = fakeCtx();
  const sotd = buildSotdCard(sotdInput({ photo: { path: 'assets/bottles/woody.jpg', credit: 'Brand / Retailer', licence: 'CC BY-SA 4.0' } }));
  assert.deepEqual(drawSotdCard(sotdCtx, sotd, { photoImage: { width: 800, height: 800 } }), shareCardSize);
  assert(sotdCtx.texts.includes('Scent of the day'));
  assert(sotdCtx.texts.includes('woody'));
  assert(sotdCtx.texts.some(text => text.includes('Cedar')));
  assert(sotdCtx.texts.some(text => text.includes('Photo: Brand / Retailer (CC BY-SA 4.0)')));
  assert.equal(sotdCtx.images.length, 1);
  // The whole bottle is contained in the box, never centre-cropped:
  // drawImage gets the image plus a destination rect only, and a square
  // source stays square inside the wide box.
  const [, , , drawnWidth, drawnHeight] = sotdCtx.images[0];
  assert.equal(sotdCtx.images[0].length, 5);
  assert.equal(drawnWidth, drawnHeight);

  // No gated photo on the card: a supplied image is still never painted.
  const bareCtx = fakeCtx();
  drawSotdCard(bareCtx, buildSotdCard(sotdInput()), { photoImage: { width: 800, height: 800 } });
  assert.equal(bareCtx.images.length, 0);
  assert(!bareCtx.texts.some(text => text.startsWith('Photo:')));

  const wrappedCtx = fakeCtx();
  assert.deepEqual(drawWrappedCard(wrappedCtx, buildWrappedCard(input())), shareCardSize);
  assert(wrappedCtx.texts.includes('My fragrance wrapped'));
  assert(wrappedCtx.texts.includes('MOST WORN'));
  assert(wrappedCtx.texts.includes('Cedar'));
  assert(wrappedCtx.texts.some(text => text.includes('Made on my device')));
});

test('Oriental and Amber bottles share one Amber family row', () => {
  const card = buildShareCard({
    catalogue: [profile({ id: 'o', family: 'Oriental' }), profile({ id: 'a', family: 'Amber' })],
    collection: [record('o'), record('a')],
    journal: { entries: [], ratings: {} },
  });
  assert.deepEqual(card.topFamilies, [{ label: 'Amber', detail: '100%' }]);
});

test('wrapped ignores future and impossible wears like its day count does', () => {
  const card = buildWrappedCard({
    journal: { ratings: {}, entries: [
      wear('r1', 'Alpha', { when: '2026-12-30T10:00:00' }),
      wear('r2', 'Future', { when: '2027-06-01T10:00:00' }),
      wear('r3', 'Impossible', { when: '2026-02-31T10:00:00' }),
    ] },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.deepEqual(card.stats.map(stat => stat.value), ['1', '1', '1']);
  assert.deepEqual(card.mostWorn.map(row => row.label), ['Alpha']);
});

test('share cards count spelling variants of one note once', () => {
  const aliasCatalogue = [
    profile({ id: 'a', name: 'A', topNotes: ['Cedar'], baseNotes: ['Cedarwood', 'Tiaré'] }),
    profile({ id: 'b', name: 'B', baseNotes: ['Cedarwood', 'Tiare'] }),
  ];
  const sotd = buildSotdCard({ catalogue: aliasCatalogue, record: record('a') });
  assert.deepEqual(sotd.notes, ['Cedar', 'Tiaré']);
  const wrapped = buildWrappedCard({
    catalogue: aliasCatalogue,
    collection: [record('a'), record('b')],
    journal: { ratings: {}, entries: [wear('rec-a', 'a'), wear('rec-b', 'b')] },
  });
  assert.deepEqual(wrapped.topNotes.slice(0, 2), [
    { label: 'Cedar', detail: '2 wears' },
    { label: 'Tiaré', detail: '2 wears' },
  ]);
});

test('share cards print only real whole-star ratings', () => {
  const base = { record: record('woody', { name: 'Woody One' }), catalogue };
  assert.equal(buildSotdCard({ ...base, journal: { ratings: { 'rec-woody': 9 } } }).rating, null);
  assert.equal(buildSotdCard({ ...base, journal: { ratings: { 'rec-woody': 4.5 } } }).rating, null);
  assert.equal(buildSotdCard({ ...base, journal: { ratings: { 'rec-woody': 9, woody: 4 } } }).rating, 4);
});

test('wrapped counts wears under an old id as the same scent', () => {
  const aliased = [profile({ id: 'new-id', name: 'Renamed One', aliases: ['old-id'], baseNotes: ['Cedar'] })];
  const card = buildWrappedCard({
    catalogue: aliased, collection: [],
    journal: { ratings: {}, entries: [wear('r1', 'old-id', { name: 'Renamed One' }), wear('r2', 'new-id', { name: 'Renamed One', when: '2026-12-02T09:00:00.000Z' })] },
    now: new Date('2026-12-31T12:00:00'),
  });
  assert.deepEqual(card.stats.map(stat => stat.value), ['2', '1', '2']);
  assert.equal(card.mostWorn[0].detail, 'Brand · 2 wears');
});

test('a photo licence must be a licence, and its URL must carry no credentials', () => {
  const base = { profile: profile({ id: 'woody', name: 'Woody One' }) };
  assert.equal(buildSotdCard({ ...base,
    photo: { path: 'assets/bottles/woody.jpg', credit: 'X', licence: 'banana' } }).photo, null);
  assert.equal(buildSotdCard({ ...base,
    photo: { url: 'https://user:pass@example.com/a.jpg', credit: 'X', licence: 'CC BY 4.0' } }).photo, null);
  assert.ok(buildSotdCard({ ...base,
    photo: { path: 'assets/bottles/woody.jpg', credit: 'X',
      licence: 'CC BY-SA 3.0 (Open Beauty Facts contributors)' } }).photo);
});

test('wrapped notes are not capped at the opening of a long pyramid', () => {
  const long = profile({
    id: 'long', name: 'Long',
    topNotes: Array.from({ length: 12 }, (_, i) => `Top${i}`),
    middleNotes: ['HeartNote'], baseNotes: ['BaseNote'],
  });
  const card = buildWrappedCard({
    catalogue: [long],
    journal: { ratings: {}, entries: [wear('rec-long', 'long')] },
    now: new Date('2026-12-31T12:00:00'),
  });
  // Every note ties at one wear, so the top five are alphabetical; the
  // heart and base notes must be in the count, not cut before it.
  assert.ok(card.topNotes.some(row => row.label === 'BaseNote'));
  assert.ok(card.topNotes.some(row => row.label === 'HeartNote'));
});

test('wrapped card stands on a junk journal instead of throwing', () => {
  for (const journal of ['junk', -1, { entries: 'junk' }, { ratings: 'junk', entries: null }]) {
    const card = buildWrappedCard({ catalogue: [], collection: [], journal });
    assert.equal(card.hasData, false);
  }
});

test('a full taste card fits above its footer without label overlap', () => {
  const rows = (labels, detail) => labels.map(label => ({ label, detail }));
  const card = {
    brand: 'SILLAGE', title: 'What my shelf says', footer: 'Made on my device with Sillage',
    stats: rows(['bottles owned', 'wears logged', 'days with a scent'], '').map((row, i) => ({ label: row.label, value: String(24 + i) })),
    topNotes: rows(['Bergamot', 'Cedarwood', 'Orange Blossom', 'Pink Pepper', 'Sandalwood'], '42%'),
    topFamilies: rows(['Woody', 'Fresh', 'Amber'], '38%'),
    topSeasons: rows(['Autumn', 'Winter'], '44%'),
    topWorn: [
      { label: 'Note di Colonia III', detail: 'Acqua di Parma · 18 wears' },
      { label: 'Wood Sage & Sea Salt', detail: 'Jo Malone London · 14 wears' },
      { label: 'A Very Long Fragrance Name Indeed', detail: 'Some Long Brand Name · 11 wears' },
    ],
  };
  const placed = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '', lineWidth: 0, textBaseline: '',
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText(text) {
      const px = Number(/(\d+)px/.exec(this.font)?.[1] || 30);
      return { width: text.length * px * 0.52 };
    },
    fillText(text, x, y) { placed.push({ text, x, y, width: this.measureText(text).width }); },
  };
  drawShareCard(ctx, card);
  for (const item of placed) {
    assert.ok(item.x + item.width <= shareCardSize.width - 80,
      `"${item.text}" runs past the right margin`);
    if (!item.text.startsWith('Made on my device')) {
      assert.ok(item.y <= shareCardSize.height - 130,
        `"${item.text}" at y=${item.y} collides with the footer`);
    }
  }
  // A row's label and its right-hand detail must not print over each other.
  const byRow = new Map();
  for (const item of placed) {
    const row = byRow.get(item.y) || [];
    row.push(item); byRow.set(item.y, row);
  }
  for (const row of byRow.values()) {
    const sorted = [...row].sort((a, b) => a.x - b.x);
    for (let i = 1; i < sorted.length; i += 1) {
      assert.ok(sorted[i - 1].x + sorted[i - 1].width <= sorted[i].x,
        `"${sorted[i - 1].text}" overlaps "${sorted[i].text}"`);
    }
  }
});

test('most worn on the taste card merges wears filed under an old id', () => {
  const catalogue = [{ id: 'a', name: 'Alpha', brand: 'Brand', aliases: ['old-a'],
    family: 'Woody', seasons: ['Spring'], topNotes: ['Rose'], middleNotes: [], baseNotes: [] }];
  const wear = (id, catalogueId, day) => ({ id, recordId: `r${id}`, catalogueId,
    name: 'Alpha', brand: 'Brand', when: `2026-12-0${day}T10:00:00Z`,
    occasion: 'Work', weather: 'Cool', note: '' });
  const card = buildShareCard({ catalogue, collection: [], wishlist: [],
    journal: { ratings: {}, entries: [wear('1', 'old-a', 1), wear('2', 'a', 2), wear('3', 'a', 3)] } });
  assert.deepEqual(card.topWorn, [{ label: 'Alpha', detail: 'Brand · 3 wears' }]);
});
