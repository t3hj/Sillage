import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scentOfTheDay, scentOfTheDayText, seasonForDate,
  thisOrThatPool, thisOrThatPair, normaliseThisOrThat,
  recordThisOrThatVote, thisOrThatStandings,
  listExport, listExportMarkdown, listExportCsv,
  buildVerdictCard, verdictCardText, drawVerdictCard, verdictCardSize,
  scentHash, parseScentHash,
} from '../dist/community.mjs';

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand', concentration: 'Eau de Parfum',
  family: 'Woody', topNotes: ['Bergamot'], middleNotes: [], baseNotes: ['Cedar'],
  seasons: ['Winter'], ...over,
});
const catalogue = [
  profile({ id: 'woody', name: 'Woody One' }),
  profile({ id: 'citrus', name: 'Citrus One', family: 'Citrus', seasons: ['Summer'], baseNotes: ['Musk'] }),
  profile({ id: 'amber', name: 'Amber One', family: 'Amber', baseNotes: ['Amber'] }),
  profile({ id: 'bare', name: 'Bare One', topNotes: [], baseNotes: [], seasons: ['Winter'] }),
];
const record = (catalogueId, over = {}) => ({
  id: `rec-${catalogueId}`, catalogueId, name: catalogueId, brand: 'Brand',
  productType: 'fragrance', ...over,
});

test('scent of the day is deterministic, seasonal and honestly labelled', () => {
  const day = new Date(2026, 11, 13); // 13 Dec, winter
  const pick = scentOfTheDay(catalogue, day);
  assert.deepEqual(scentOfTheDay([...catalogue].reverse(), day), pick, 'catalogue order cannot shift the pick');
  assert.equal(pick.season, 'Winter');
  assert.ok(pick.profile.seasons.includes('Winter'));
  assert.ok(pick.headlineNotes.length > 0, 'note-less profiles are not picked while seasonal ones exist');
  assert.match(pick.reason, /same pick for everyone today, not a popularity ranking/);
  assert.match(scentOfTheDayText(pick), /Scent of the day — Brand/);
  assert.equal(seasonForDate(new Date(2026, 6, 1)), 'Summer');
  assert.equal(scentOfTheDay([], day), null);
  // A different day is allowed a different scent; the pool stays seasonal.
  for (let offset = 0; offset < 30; offset += 1) {
    const next = scentOfTheDay(catalogue, new Date(2026, 11, 13 + offset));
    assert.ok(next.profile.seasons.includes(next.season));
  }
});

test('this-or-that pool is only scents the wearer has a stake in', () => {
  const pool = thisOrThatPool({
    catalogue,
    collection: [record('woody'), record('citrus', { id: 'demo-citrus', demo: true })],
    wishlist: [{ id: 'wish-amber', catalogueId: 'amber', brand: 'Brand', name: 'Amber One' }],
    verdicts: { bare: { verdict: 'dislike', note: '' }, citrus: { verdict: 'love', note: '' } },
  });
  assert.deepEqual(pool.map(p => p.id), ['amber', 'citrus', 'woody'],
    'demo bottles and disliked verdicts stay out; loved verdicts are in');
});

test('this-or-that pairs are deterministic, distinct and need two scents', () => {
  const pool = thisOrThatPool({ catalogue, collection: [record('woody'), record('citrus'), record('amber')] });
  const day = new Date(2026, 11, 13);
  const pair = thisOrThatPair(pool, day, 0);
  assert.deepEqual(thisOrThatPair(pool, day, 0), pair);
  assert.notEqual(pair[0].id, pair[1].id);
  for (let round = 0; round < 20; round += 1) {
    const next = thisOrThatPair(pool, day, round);
    assert.notEqual(next[0].id, next[1].id);
  }
  assert.equal(thisOrThatPair(pool.slice(0, 1), day), null);
  assert.equal(thisOrThatPair([], day), null);
});

test('this-or-that tally is the wearer’s own score and survives junk input', () => {
  let state = recordThisOrThatVote(null, 'woody');
  state = recordThisOrThatVote(state, 'woody');
  state = recordThisOrThatVote(state, 'amber');
  assert.equal(state.played, 3);
  const pool = thisOrThatPool({ catalogue, collection: [record('woody'), record('amber')] });
  const standings = thisOrThatStandings(state, pool);
  assert.equal(standings.played, 3);
  assert.deepEqual(standings.rows.map(row => [row.profile.id, row.wins]), [['woody', 2], ['amber', 1]]);
  assert.deepEqual(normaliseThisOrThat({ wins: { __proto__: 9, woody: -1, amber: 2.5 }, played: 'x' }),
    { wins: {}, played: 0 });
  // A scent no longer in the pool drops off the standings quietly.
  assert.deepEqual(thisOrThatStandings(state, pool.slice(0, 1)).rows.map(row => row.profile.id), ['amber']);
});

test('list export carries owned, wishlist and verdicts — no ids or private notes', () => {
  const lists = listExport({
    catalogue,
    collection: [record('woody', { name: 'Woody One', note: 'private shelf note' }),
      record('citrus', { id: 'demo-citrus', demo: true, name: 'Demo Bottle' })],
    wishlist: [{ id: 'wish-amber', catalogueId: 'amber', brand: 'Brand', name: 'Amber One', priority: 'top', note: 'private wish note' }],
    verdicts: { citrus: { verdict: 'love', note: 'too sweet on skin' } },
    journal: { ratings: { 'rec-woody': 4 } },
  });
  const markdown = listExportMarkdown(lists);
  assert.match(markdown, /## On my shelf \(1\)/);
  assert.match(markdown, /Woody One.*★★★★☆/);
  assert.match(markdown, /## Wishlist \(1\)/);
  assert.match(markdown, /Amber One.*top priority/);
  assert.match(markdown, /## My verdicts \(1\)/);
  assert.match(markdown, /Citrus One.*love it/);
  for (const forbidden of ['Demo Bottle', 'private shelf note', 'private wish note', 'too sweet on skin', 'rec-woody']) {
    assert(!markdown.includes(forbidden), `export leaked ${forbidden}`);
  }
  const csv = listExportCsv(lists);
  assert.match(csv, /^list,brand,name,concentration,detail/);
  assert.match(csv, /owned,Brand,Woody One,Eau de Parfum,4\/5/);
  assert.match(listExportMarkdown(listExport({})), /Nothing here yet/);
});

test('verdict card shares the call, never the private note', () => {
  const card = buildVerdictCard(catalogue[0], { verdict: 'love', note: 'too sweet on skin' });
  assert.equal(card.verdict, 'Love it');
  assert.deepEqual(card.notes, ['Bergamot', 'Cedar']);
  assert(!JSON.stringify(card).includes('too sweet'));
  assert.match(verdictCardText(card), /Brand Woody One — love it\./);
  assert.equal(buildVerdictCard(catalogue[0], null), null);
  assert.equal(buildVerdictCard(catalogue[0], { verdict: 'bogus' }), null);
  const texts = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '', lineWidth: 0, textBaseline: '',
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText: text => ({ width: text.length * 10 }),
    fillText: text => texts.push(text),
  };
  assert.deepEqual(drawVerdictCard(ctx, card), verdictCardSize);
  assert(texts.includes('Love it') && texts.includes('Woody One'));
  // The card wears the app palette, not a leftover cobalt and lime.
  const fills = [];
  const themed = { ...ctx, set fillStyle(value) { fills.push(value); }, get fillStyle() { return fills.at(-1); } };
  drawVerdictCard(themed, card);
  for (const offTheme of ['#3556e8', '#c8f169', '#070a12', '#a9b2c3']) {
    assert(!fills.includes(offTheme), `verdict card still paints ${offTheme}`);
  }
  assert(fills.includes('#d9b45c') && fills.includes('#0a0f0c'));
  // A long name wraps inside the card instead of running off it.
  const longTexts = [];
  const longCtx = { ...ctx, fillText: text => longTexts.push(text) };
  drawVerdictCard(longCtx, {
    ...card,
    name: 'An Extremely Long Fragrance Name That Cannot Possibly Fit On A Single Line Of The Card At All',
    notes: ['Bergamot', 'Sandalwood', 'Madagascar Vanilla', 'Tonka Bean', 'Ambroxan'],
  });
  assert(longTexts.includes('All'), 'long card text is wrapped, not clipped');
  assert(longTexts.every(text => text.length * 10 <= 912), 'no painted line exceeds the card');
});

test('a scent link round-trips, resolves aliases and forgives stale ids', () => {
  const withAlias = [...catalogue, profile({ id: 'renamed', aliases: ['old-name'] })];
  assert.equal(scentHash('woody'), '#scent=woody');
  assert.equal(parseScentHash('#scent=woody', withAlias), 'woody');
  assert.equal(parseScentHash('#scent=old-name', withAlias), 'renamed', 'an old alias lands on the current profile');
  assert.equal(parseScentHash('#scent=WOODY', withAlias), 'woody', 'a shouted link still lands');
  assert.equal(parseScentHash('#scent=OLD-NAME', withAlias), 'renamed');
  assert.equal(parseScentHash('#scent=gone', withAlias), null, 'a stale link resolves to nothing, not a guess');
  for (const hash of ['', '#explore', '#scent', '#scent=', '#scent=woody,amber', '#scent=woody ', '#compare=woody']) {
    assert.equal(parseScentHash(hash, withAlias), null, `${hash} is not a scent link`);
  }
  assert.equal(parseScentHash('#scent=woody', []), null);
  assert.equal(parseScentHash(null, withAlias), null);
});

test('the app wires scent links through open, close, back and landing', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /data-share-scent=/, 'the profile offers a copy-link action');
  assert.match(app, /history\[isScentHash\(\)\?'replaceState':'pushState'\]/,
    'opening pushes once; an alias link is rewritten in place so Back cannot loop');
  assert.match(app, /addEventListener\('close',\(\)=>\{if\(detailOpenId&&location\.hash===scentHash\(detailOpenId\)\)history\.replaceState/,
    'closing returns the address bar to the view behind, with no extra history entry');
  assert.match(app, /if\(isScentHash\(\)\)\{const id=parseScentHash\(location\.hash,catalogue\)/,
    'back, forward and pasted links open the profile');
  assert.match(app, /linkedScent=parseScentHash\(location\.hash,catalogue\)/,
    'landing on a scent link opens it over Explore');
  assert.match(app, /That scent link is no longer in the catalogue/,
    'a stale link says so plainly instead of guessing');
});

test('scent of the day headline notes cover flat and incomplete pyramids', () => {
  const flat = [{ id: 'flat', name: 'Flat', brand: 'Brand', seasons: ['Winter'],
    topNotes: [], middleNotes: ['Iris', 'Musk'], baseNotes: [], notesAreFlat: true }];
  assert.deepEqual(scentOfTheDay(flat, new Date(2026, 11, 13)).headlineNotes, ['Iris', 'Musk']);
  const repeated = [{ id: 'rep', name: 'Rep', brand: 'Brand', seasons: ['Winter'],
    topNotes: ['Lavender'], middleNotes: ['Lavender', 'Jasmine'], baseNotes: ['Lavender', 'Vanilla'] }];
  assert.deepEqual(scentOfTheDay(repeated, new Date(2026, 11, 13)).headlineNotes,
    ['Lavender', 'Jasmine', 'Vanilla']);
});

test('csv export keeps formula-looking names as text', () => {
  const csv = listExportCsv({
    owned: [{ brand: '=HYPERLINK("https://example.invalid")', name: '+SUM(1+1)', concentration: '', family: 'Woody', rating: null }],
    wishlist: [{ brand: '@Brand', name: '-Name', concentration: '', priority: 'Watching' }],
    verdicts: [],
  });
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /'\+SUM/);
  assert.match(csv, /'@Brand,'-Name/);
  assert.doesNotMatch(csv, /(^|,)=HYPERLINK/m);
});

test('scent of the day never repeats two days running', () => {
  const small = Array.from({ length: 8 }, (_, i) => ({
    id: `scent-${i}`, name: `Scent ${i}`, brand: 'Brand',
    seasons: ['Spring', 'Summer', 'Autumn', 'Winter'],
    topNotes: ['Bergamot'], middleNotes: [], baseNotes: [],
  }));
  let previous = '';
  for (let offset = 0; offset < 365; offset += 1) {
    const pick = scentOfTheDay(small, new Date(2027, 0, 1 + offset));
    assert.notEqual(pick.profile.id, previous, `repeat at offset ${offset}`);
    previous = pick.profile.id;
  }
});

test('this-or-that tally cannot be poisoned or claim impossible rounds', () => {
  const poisoned = recordThisOrThatVote({ wins: {}, played: 0 }, '__proto__');
  assert.deepEqual(poisoned, { wins: {}, played: 0 });
  assert.equal({}.polluted, undefined);
  assert.deepEqual(recordThisOrThatVote({ wins: {}, played: 0 }, 'x'.repeat(121)),
    { wins: {}, played: 0 });
  assert.equal(normaliseThisOrThat({ wins: { a: 5 }, played: 2 }).played, 5,
    'five wins came from at least five rounds');
  const capped = recordThisOrThatVote({ wins: { a: 100000 }, played: 1000000 }, 'a');
  assert.equal(capped.wins.a, 100000);
  assert.equal(capped.played, 1000000);
});

test('scent of the day discloses an estimated season tag and dedupes note spellings', () => {
  const estimated = [profile({ id: 'est', estimated: ['seasons'],
    topNotes: ['Cedar'], middleNotes: ['Cedarwood'], baseNotes: ['Musk'] })];
  const pick = scentOfTheDay(estimated, new Date(2026, 11, 13));
  assert.match(pick.reason, /Its season tag is estimated\./);
  assert.deepEqual(pick.headlineNotes, ['Cedar', 'Musk']);
  const plain = scentOfTheDay([profile({ id: 'plain' })], new Date(2026, 11, 13));
  assert.doesNotMatch(plain.reason, /estimated/);
});

test('shared text strips bidi controls and exports escape Markdown', () => {
  const lists = listExport({ catalogue: [profile({ family: 'Oriental' })],
    collection: [{ id: 'r1', catalogueId: 'a', name: 'x](https://example.invalid) **y**',
      brand: 'Good\u202eEvil', productType: 'fragrance' }] });
  assert.equal(lists.owned[0].brand, 'GoodEvil');
  assert.equal(lists.owned[0].family, 'Amber');
  const md = listExportMarkdown(lists);
  assert.match(md, /x\\\]\(https:/);
  assert.doesNotMatch(md, /[^\\]\]\(https:/);
  // A newline in a name cannot forge a heading in the export.
  const forged = listExportMarkdown({ owned: [{ brand: 'B', name: 'X\n## Injected',
    concentration: '', family: '', rating: null }], wishlist: [], verdicts: [] });
  assert.doesNotMatch(forged, /^## Injected/m);
});

test('verdict card dedupes canonical notes and honours unavailable notes', () => {
  const card = buildVerdictCard(profile({ family: 'Oriental',
    topNotes: ['Cedar', 'Cedarwood', 'Tiaré', 'Tiare'] }), { verdict: 'love' });
  assert.deepEqual(card.notes, ['Cedar', 'Tiaré']);
  assert.equal(card.family, 'Amber');
  const bare = buildVerdictCard(profile({ notesUnavailable: true }), { verdict: 'like' });
  assert.deepEqual(bare.notes, []);
});

test('exports treat out-of-range ratings as unrated instead of crashing',()=>{
  const lists={owned:[{brand:'A',name:'B',concentration:'',family:'Woody',rating:9},
    {brand:'C',name:'D',concentration:'',family:'Floral',rating:2.5},
    {brand:'E',name:'F',concentration:'',family:'Citrus',rating:4}],wishlist:[],verdicts:[]};
  const md=listExportMarkdown(lists);
  assert(!md.includes('★★★★★'));
  assert(md.includes('★★★★☆'));
  const csv=listExportCsv(lists);
  assert(!csv.includes('9/5')&&!csv.includes('2.5/5')&&csv.includes('4/5'));
});

test('invalid dates invent no season and export fields forge no headings', () => {
  assert.equal(seasonForDate(new Date('not a date')), '');
  assert.equal(scentOfTheDay(catalogue, new Date('not a date')), null);
  const pair = thisOrThatPair(catalogue, new Date('not a date'));
  assert.equal(pair.length, 2);
  assert.notEqual(pair[0].id, pair[1].id);
  const markdown = listExportMarkdown({
    owned: [],
    wishlist: [{ brand: 'A', name: 'B', priority: 'x\n# Forged' }],
    verdicts: [{ brand: 'A', name: 'B', verdict: 'y\n## Forged' }],
  });
  assert.doesNotMatch(markdown, /^# Forged/m);
  assert.doesNotMatch(markdown, /^## Forged/m);
});

test('old alias ids still count in the pool and the export', () => {
  const aliased = [profile({ id: 'new-id', name: 'Renamed One', aliases: ['old-id'] })];
  const pool = thisOrThatPool({ catalogue: aliased, collection: [record('old-id')] });
  assert.deepEqual(pool.map(p => p.id), ['new-id']);
  const lists = listExport({
    catalogue: aliased,
    collection: [record('old-id', { name: 'Renamed One', concentration: '' })],
    wishlist: [{ id: 'w1', catalogueId: 'old-id', name: 'Renamed One', brand: 'Brand', priority: 'top' }],
    verdicts: { 'old-id': { verdict: 'like', note: '' }, 'new-id': { verdict: 'love', note: '' } },
    journal: { ratings: { 'rec-old-id': 9, 'new-id': 5 } },
  });
  assert.equal(lists.owned[0].family, 'Woody');
  assert.equal(lists.owned[0].concentration, 'Eau de Parfum');
  assert.equal(lists.owned[0].rating, 5, 'junk on the bottle does not hide the profile rating');
  assert.equal(lists.wishlist[0].concentration, 'Eau de Parfum');
  assert.deepEqual(lists.verdicts, [{ brand: 'Brand', name: 'Renamed One', concentration: 'Eau de Parfum', verdict: 'Love it' }]);
});

test('standings merge wins filed under an old id, exports name the edition', () => {
  const pool = [profile({ id: 'a', aliases: ['old-a'] })];
  const standings = thisOrThatStandings({ wins: { 'old-a': 2, a: 1 }, played: 3 }, pool);
  assert.equal(standings.rows.length, 1);
  assert.equal(standings.rows[0].wins, 3);
  const lists = listExport({ catalogue: pool, verdicts: { a: { verdict: 'love' } } });
  assert.equal(lists.verdicts[0].concentration, 'Eau de Parfum');
  assert.match(listExportCsv(lists), /verdict,Brand,Alpha,Eau de Parfum,Love it/);
  assert.match(listExportMarkdown(lists), /Alpha\*\* \(Eau de Parfum\)/);
});

test('a seasonless scent of the day does not claim a season pool', () => {
  const pick = scentOfTheDay(
    [profile({ id: 'a', seasons: ['Summer'] }), profile({ id: 'b', seasons: ['Summer'] })],
    new Date('2026-12-31T12:00:00'));
  assert.match(pick.reason, /not season-matched/);
});

test('identity collisions and string note tiers do not invent scents', () => {
  const base = { brand: 'B', family: 'Woody', topNotes: ['Bergamot'],
    middleNotes: ['Rose'], baseNotes: ['Musk'], seasons: ['Winter'] };
  const a = { ...base, id: 'a', name: 'A', aliases: ['x'] };
  const x = { ...base, id: 'x', name: 'X' };
  assert.equal(parseScentHash('#scent=x', [a, x]), 'x');
  assert.equal(thisOrThatPair([a, a], new Date(), 0), null,
    'a scent is never paired against itself');
  const stringy = { ...base, id: 's', name: 'S', topNotes: 'Vanilla',
    middleNotes: [], baseNotes: [] };
  assert.deepEqual(scentOfTheDay([stringy], new Date(2026, 0, 15)).headlineNotes, [],
    'a string tier is not a list of one-letter notes');
  const exported = listExport({ catalogue: [{ ...a, aliases: ['old-a', 'older-a'],
      concentration: 'Eau de Parfum' }],
    collection: [{ id: 'r1', name: 'A', brand: '   ', catalogueId: 'old-a',
      productType: 'fragrance' }],
    journal: { ratings: { 'older-a': 5 } },
    wishlist: [{ id: 'w', name: 'W', brand: 'B', priority: 'Top' }] });
  assert.equal(exported.owned[0].brand, 'B');
  assert.equal(exported.owned[0].rating, 5);
  assert.equal(exported.wishlist[0].priority, 'Top priority');
});

test('the CSV export keeps family and rating together', () => {
  const csv = listExportCsv({ owned: [{ brand: 'B', name: 'A', concentration: 'EDP', family: 'Floral', rating: 4 }], wishlist: [], verdicts: [] });
  assert.match(csv, /owned,B,A,EDP,4\/5 · Floral/);
});

test('a demo wishlist entry is not the wearer\'s stake or export', () => {
  // Demo bottles were stripped from the pool and the export, but a
  // demo wishlist item rode both as if the wearer had chosen it.
  const wishlist = [{ id: 'demo-amber', catalogueId: 'amber', brand: 'Brand', name: 'Amber One' }];
  assert.deepEqual(thisOrThatPool({ catalogue, wishlist }).map(p => p.id), []);
  assert.deepEqual(listExport({ catalogue, wishlist }).wishlist, []);
});
