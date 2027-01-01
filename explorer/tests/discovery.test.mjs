import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noteCatalogue, scentsWithNote, relatedNotes, tasteProfile } from '../dist/discovery.mjs';
import { notesOf, normalise, noteKey, similarProfiles, familyLabel } from '../dist/engine.mjs';

const load = p => JSON.parse(readFileSync(new URL(`../dist/${p}`, import.meta.url)));
const merged = [...load('catalogue.json'), ...load('catalogue-extra.json'), ...load('catalogue-scento.json')]
  .filter((f, i, all) => all.findIndex(other => other.id === f.id) === i);

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand', family: 'Woody', subfamily: '',
  topNotes: [], middleNotes: [], baseNotes: [], seasons: [], vibes: [], ...over,
});

test('notes explorer counts every catalogue note from the data itself', () => {
  const notes = noteCatalogue(merged);
  const distinct = new Set(merged.flatMap(f => notesOf(f).map(noteKey)));
  assert.equal(notes.length, distinct.size);
  assert(notes.length > 400);
  // Most common first, ties alphabetical, and counts are real profile counts.
  for (let i = 1; i < notes.length; i++) {
    assert(notes[i - 1].count > notes[i].count
      || (notes[i - 1].count === notes[i].count && notes[i - 1].note.localeCompare(notes[i].note) <= 0));
  }
  const bergamot = notes.find(n => n.key === 'bergamot');
  assert.equal(bergamot.count, merged.filter(f => notesOf(f).some(n => normalise(n) === 'bergamot')).length);
  assert(bergamot.tiers.top > 0);
  assert(bergamot.families.length > 0 && bergamot.families[0].count <= bergamot.count);
  assert.deepEqual(noteCatalogue(merged), notes);
});

test('notes explorer search is accent-insensitive and fuzzy like catalogue search', () => {
  assert(noteCatalogue(merged, { query: 'bergamot' }).some(n => n.key === 'bergamot'));
  assert(noteCatalogue(merged, { query: 'vetiverr' }).some(n => n.key === 'vetiver'));
  assert.deepEqual(noteCatalogue(merged, { query: 'zzzznope' }), []);
  assert.equal(noteCatalogue(merged, { limit: 5 }).length, 5);
  assert.deepEqual(noteCatalogue(null), []);
  assert.deepEqual(noteCatalogue([null, {}, { id: 'x' }]), []);
});

test('spelling variants of one note are a single entry with the common spelling', () => {
  const catalogue = [
    profile({ id: 'a', baseNotes: ['Woody Notes'] }),
    profile({ id: 'b', name: 'Beta', baseNotes: ['Woody notes'] }),
    profile({ id: 'c', name: 'Gamma', baseNotes: ['Woody Notes', 'woody notes'] }),
  ];
  const notes = noteCatalogue(catalogue);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].count, 3);
  assert.equal(notes[0].note, 'Woody Notes');
  assert.deepEqual(notes[0].tiers, { top: 0, middle: 0, base: 3, flat: 0 });
});

test('scents with a note are deepest-tier first and genuinely contain it', () => {
  const catalogue = [
    profile({ id: 'top', name: 'Top', brand: 'Zed', topNotes: ['Iris'] }),
    profile({ id: 'base', name: 'Base', brand: 'Zed', baseNotes: ['Iris'] }),
    profile({ id: 'heart', name: 'Heart', brand: 'Alpha', middleNotes: ['iris'] }),
    profile({ id: 'both', name: 'Both', brand: 'Alpha', topNotes: ['Iris'], baseNotes: ['Iris'] }),
    profile({ id: 'none', name: 'None', topNotes: ['Mint'] }),
  ];
  const found = scentsWithNote(catalogue, 'IRIS');
  assert.deepEqual(found.map(r => r.profile.id), ['both', 'base', 'heart', 'top']);
  assert.deepEqual(found[0].tiers, ['top', 'base']);
  assert.equal(found[0].tier, 'base');
  assert.equal(scentsWithNote(catalogue, 'iris', { limit: 2 }).length, 2);
  assert.deepEqual(scentsWithNote(catalogue, 'not a note'), []);
  assert.deepEqual(scentsWithNote(null, 'iris'), []);

  const real = scentsWithNote(merged, 'Bergamot');
  assert(real.length > 100);
  assert(real.every(r => notesOf(r.profile).some(n => normalise(n) === 'bergamot')));
  assert.equal(new Set(real.map(r => r.profile.id)).size, real.length);
  assert.deepEqual(scentsWithNote(merged, 'bergamot').map(r => r.profile.id), real.map(r => r.profile.id));
});

test('flat profiles give no note position, in counts or scent lists', () => {
  const catalogue = [
    profile({ id: 'flat', name: 'Flat', middleNotes: ['Bergamot', 'Musk'], notesAreFlat: true }),
    profile({ id: 'heart', name: 'Heart', middleNotes: ['Bergamot'] }),
    profile({ id: 'top', name: 'Top', topNotes: ['Bergamot'] }),
  ];
  const bergamot = noteCatalogue(catalogue).find(n => n.key === 'bergamot');
  assert.equal(bergamot.count, 3);
  assert.deepEqual(bergamot.tiers, { top: 1, middle: 1, base: 0, flat: 1 });
  const found = scentsWithNote(catalogue, 'Bergamot');
  assert.deepEqual(found.map(r => [r.profile.id, r.tier]), [
    ['heart', 'middle'],
    ['top', 'top'],
    ['flat', 'flat'],
  ]);
});

test('related notes come from co-occurrence, never the note itself', () => {
  const catalogue = [
    profile({ id: 'a', topNotes: ['Bergamot'], baseNotes: ['Cedar', 'Musk'] }),
    profile({ id: 'b', name: 'Beta', topNotes: ['Bergamot'], baseNotes: ['Cedar'] }),
    profile({ id: 'c', name: 'Gamma', topNotes: ['Lemon'], baseNotes: ['Musk'] }),
  ];
  assert.deepEqual(relatedNotes(catalogue, 'bergamot'), [
    { note: 'Cedar', key: 'cedarwood', count: 2 },
    { note: 'Musk', key: 'musk', count: 1 },
  ]);
  assert.deepEqual(relatedNotes(catalogue, 'missing'), []);
  const real = relatedNotes(merged, 'Vanilla');
  assert(real.length === 8 && real.every(n => n.key !== 'vanilla' && n.count > 0));
});

test('related notes rank distinctive partners over ubiquitous ones', () => {
  // Raw co-occurrence only repeated the catalogue's base rates:
  // Oud's partners read Amber, Patchouli, Musk, Rose — the four
  // commonest notes in the catalogue — with saffron, its signature
  // pairing, seventh. Lift over the base rate puts saffron first
  // while the count shown stays the true pairing count.
  assert.equal(relatedNotes(merged, 'Oud')[0].note, 'Saffron');
  assert.equal(relatedNotes(merged, 'Fig')[0].note, 'Violet Leaf');
  const catalogue = [
    ...Array.from({ length: 6 }, (_, i) => profile({
      id: `oud-${i}`, middleNotes: ['Oud', 'Saffron'], baseNotes: ['Musk'],
    })),
    ...Array.from({ length: 20 }, (_, i) => profile({
      id: `musk-${i}`, middleNotes: ['Rose'], baseNotes: ['Musk'],
    })),
  ];
  const related = relatedNotes(catalogue, 'Oud');
  assert.deepEqual(related[0], { note: 'Saffron', key: 'saffron', count: 6 });
  assert.ok(related.findIndex(n => n.note === 'Musk') > 0,
    'the ubiquitous note no longer leads on base rate alone');
});


test('similar scents explain shared notes, family and seasons', () => {
  const catalogue = [
    profile({ id: 'target', family: 'Woody', subfamily: 'Woody Spicy', seasons: ['Winter', 'Spring'], vibes: ['Dark'], baseNotes: ['Cedar', 'Musk'] }),
    profile({ id: 'kin', name: 'Kin', family: 'Woody', subfamily: 'Woody Spicy', seasons: ['Winter', 'Autumn'], vibes: ['Dark', 'Sexy'], baseNotes: ['Cedar', 'Musk'] }),
    profile({ id: 'far', name: 'Far', family: 'Citrus', seasons: ['Summer'], vibes: ['Fresh'], topNotes: ['Cedar'] }),
    // Fillers make spring common and winter rare, as in the real catalogue.
    ...Array.from({ length: 8 }, (_, i) => profile({ id: `filler-${i}`, name: `Filler ${i}`, seasons: ['Spring'], baseNotes: ['Vanilla'] })),
  ];
  const [first] = similarProfiles(catalogue[0], catalogue);
  assert.equal(first.profile.id, 'kin');
  assert.deepEqual(first.sharedNotes, ['Cedar', 'Musk']);
  assert.deepEqual(first.sharedSeasons, ['Winter']);
  assert.deepEqual(first.sharedVibes, ['Dark']);
  assert.equal(first.familyMatch, true);
  assert.equal(first.subfamilyMatch, true);
  assert.match(first.reason, /^Shares Cedar and Musk · both woody spicy · both suit winter$/);
  assert(first.reasons.includes('both dark'));
  assert.deepEqual(similarProfiles(catalogue[0], catalogue), similarProfiles(catalogue[0], catalogue));
});

test('similar reasons on the real catalogue name only genuinely shared facts', () => {
  for (const target of [merged[0], merged.find(f => f.id === 'mfk-baccarat-rouge-540')]) {
    for (const r of similarProfiles(target, merged)) {
      assert(r.sharedNotes.length > 0);
      assert(r.sharedNotes.every(n => notesOf(r.profile).some(m => noteKey(m) === noteKey(n))));
      assert(r.sharedSeasons.every(s => (r.profile.seasons || []).includes(s) && (target.seasons || []).includes(s)));
      if (r.familyMatch) assert.equal(normalise(familyLabel(r.profile.family)), normalise(familyLabel(target.family)));
      assert.equal(r.reason, r.reasons.slice(0, 3).join(' · '));
    }
  }
});

const record = (catalogueId, over = {}) => ({
  id: `rec-${catalogueId}`, catalogueId, name: catalogueId, brand: 'Brand',
  concentration: 'Eau de Parfum', productType: 'fragrance', variantStatus: 'confirmed', ...over,
});
const wear = (recordId, catalogueId, over = {}) => ({
  id: `wear-${recordId}-${Math.random()}`, recordId, catalogueId, name: catalogueId, brand: 'Brand',
  when: '2026-12-01T09:00:00', occasion: 'Work', weather: 'Cold', note: '', ...over,
});

test('taste profile is empty without records and never throws on malformed input', () => {
  for (const input of [undefined, {}, { catalogue: null, collection: 'bad', journal: [], wishlist: {} }]) {
    const taste = tasteProfile(input);
    assert.equal(taste.hasData, false);
    assert.deepEqual(taste.topNotes, []);
    assert.deepEqual(taste.gaps, []);
    assert.equal(taste.counts.profiles, 0);
  }
});

test('taste profile weighs owned, rated, worn and wishlist scents', () => {
  const catalogue = [
    profile({ id: 'woody', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] }),
    profile({ id: 'citrus', name: 'Citrus', family: 'Citrus', seasons: ['Summer'], topNotes: ['Bergamot'] }),
    profile({ id: 'floral', name: 'Floral', family: 'Floral', seasons: ['Spring'], middleNotes: ['Rose'] }),
  ];
  const taste = tasteProfile({
    catalogue,
    collection: [record('woody'), record('citrus')],
    journal: { ratings: { 'rec-woody': 5 }, entries: [wear('rec-woody', 'woody'), wear('rec-woody', 'woody')] },
    wishlist: [{ id: 'wish-floral', catalogueId: 'floral', priority: 'top' }],
  });
  assert.equal(taste.hasData, true);
  assert.deepEqual(taste.counts, { owned: 2, wishlist: 1, wears: 2, rated: 1, profiles: 3, unlinked: 0 });
  // Woody: 3 owned + 2 for five stars + 2 wears = 7 of 7+3+3 total weight.
  assert.equal(taste.topFamilies[0].label, 'Woody');
  assert.equal(taste.topFamilies[0].score, 7);
  assert.equal(taste.topNotes[0].note, 'Cedar');
  assert.equal(taste.topSeasons[0].label, 'Winter');
  assert(Math.abs(taste.topFamilies.reduce((sum, f) => sum + f.share, 0) - 1) < 0.01);
});

test('demo records, wears and ratings never shape the taste profile', () => {
  const catalogue = [
    profile({ id: 'real', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] }),
    profile({ id: 'demo-scent', name: 'Demo', family: 'Gourmand', seasons: ['Summer'], baseNotes: ['Vanilla'] }),
  ];
  const taste = tasteProfile({
    catalogue,
    collection: [record('real'), record('demo-scent', { id: 'demo-demo-scent', demo: true })],
    journal: {
      ratings: { 'demo-demo-scent': 5 },
      entries: [wear('demo-demo-scent', 'demo-scent'), wear('rec-real', 'real')],
    },
    wishlist: [{ id: 'demo-wish', catalogueId: 'demo-scent', priority: 'top' }],
  });
  assert.deepEqual(taste.counts, { owned: 1, wishlist: 0, wears: 1, rated: 0, profiles: 1, unlinked: 0 });
  assert.deepEqual(taste.topFamilies.map(f => f.label), ['Woody']);
  assert(!taste.topNotes.some(n => n.key === 'vanilla'));
});

test('wishlist scents already owned are not double-counted; wears are capped', () => {
  const catalogue = [
    profile({ id: 'a', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] }),
    profile({ id: 'b', name: 'Beta', family: 'Citrus', seasons: ['Summer'], topNotes: ['Bergamot'] }),
  ];
  const taste = tasteProfile({
    catalogue,
    collection: [record('a'), record('b')],
    journal: { ratings: {}, entries: Array.from({ length: 20 }, () => wear('rec-a', 'a')) },
    wishlist: [{ id: 'wish-a', catalogueId: 'a', priority: 'top' }],
  });
  assert.equal(taste.counts.wishlist, 0);
  assert.equal(taste.topFamilies.find(f => f.label === 'Woody').score, 11); // 3 owned + 8 capped wears
});

test('taste gaps name missing families and thin seasons from the catalogue', () => {
  const catalogue = [
    ...Array.from({ length: 12 }, (_, i) => profile({ id: `floral-${i}`, name: `Floral ${i}`, family: 'Floral', seasons: ['Spring'], middleNotes: ['Rose'] })),
    profile({ id: 'w1', name: 'W1', family: 'Woody', seasons: ['Winter', 'Autumn'], baseNotes: ['Cedar'] }),
    profile({ id: 'w2', name: 'W2', family: 'Woody', seasons: ['Winter'], baseNotes: ['Musk'] }),
    profile({ id: 'w3', name: 'W3', family: 'Amber', seasons: ['Autumn'], baseNotes: ['Vanilla'] }),
    profile({ id: 's1', name: 'S1', family: 'Citrus', seasons: ['Summer'], topNotes: ['Bergamot'] }),
  ];
  const taste = tasteProfile({ catalogue, collection: [record('w1'), record('w2'), record('w3')], journal: null, wishlist: [] });
  assert(taste.gaps.some(g => g.kind === 'family' && g.label === 'Floral'));
  assert(taste.gaps.some(g => g.kind === 'season' && g.label === 'Summer'));
  assert(!taste.gaps.some(g => g.label === 'Woody' || g.label === 'Winter'));
  // A shelf of one is too small to call anything a gap.
  const small = tasteProfile({ catalogue, collection: [record('w1')], journal: null, wishlist: [] });
  assert.deepEqual(small.gaps, []);
});

test('taste profile on the real catalogue is deterministic and non-mutating', () => {
  const input = {
    catalogue: merged,
    collection: merged.slice(0, 6).map(f => record(f.id)),
    journal: { ratings: {}, entries: [wear(`rec-${merged[0].id}`, merged[0].id)] },
    wishlist: [{ id: 'wish-x', catalogueId: merged[10].id, priority: 'normal' }],
  };
  const snapshot = JSON.stringify(input);
  const first = tasteProfile(input);
  assert.deepEqual(tasteProfile(input), first);
  assert.equal(JSON.stringify(input), snapshot);
  assert(first.topNotes.length > 0 && first.topFamilies.length > 0 && first.topSeasons.length > 0);
  assert(first.topNotes.every(n => n.count >= 1 && n.share > 0));
});

test('note taxonomy merges true synonyms and case variants, keeps near neighbours distinct', async () => {
  const { noteKey, hasNote } = await import('../dist/engine.mjs');
  assert.equal(noteKey('Ambrox'), noteKey('Ambroxan'));
  assert.equal(noteKey('Litchi'), noteKey('Lychee'));
  assert.equal(noteKey('Cedar'), noteKey('Cedarwood'));
  assert.equal(noteKey('Woody Notes'), noteKey('woody notes'));
  assert.equal(noteKey('Muguet'), noteKey('Lily of the Valley'));
  assert.equal(noteKey('Whiskey'), noteKey('Whisky'));
  assert.equal(noteKey('Licorice'), noteKey('Liquorice'));
  assert.equal(noteKey('Redcurrant'), noteKey('Red currant'));
  assert.equal(noteKey('Peru Balsam'), noteKey('Balsam of Peru'));
  // Balsam Fir is Fir Balsam reordered, as Peru Balsam is: the one
  // profile listing it sat outside the Fir Balsam note and guide.
  assert.equal(noteKey('Balsam Fir'), noteKey('Fir Balsam'));
  assert.equal(noteKey('Blonde Woods'), noteKey('Blond Woods'));
  // Cacao is cocoa, pine needles are the pine needle, and the ambrette
  // and juniper notes are their seeds and berries: each split spelling
  // sat outside the main note's count, partners and search.
  assert.equal(noteKey('Cacao'), noteKey('Cocoa'));
  assert.equal(noteKey('Pine Needles'), noteKey('Pine Needle'));
  assert.equal(noteKey('Ambrette Seeds'), noteKey('Ambrette'));
  assert.equal(noteKey('Juniper Berry'), noteKey('Juniper'));
  // Animalic is the animalic notes, and a tobacco flower is the
  // tobacco blossom: each lone spelling sat outside the main note.
  assert.equal(noteKey('Animalic'), noteKey('Animalic Notes'));
  assert.equal(noteKey('Tobacco Flower'), noteKey('Tobacco Blossom'));
  assert.notEqual(noteKey('Spice'), noteKey('Spices'));
  assert.notEqual(noteKey('Sea Notes'), noteKey('Marine Notes'));
  assert.notEqual(noteKey('Orris'), noteKey('Iris'));
  assert.notEqual(noteKey('White Musk'), noteKey('Musk'));
  assert.notEqual(noteKey('Virginia Cedar'), noteKey('Cedarwood'));
  const profile = { topNotes: ['Litchi'], middleNotes: [], baseNotes: ['Ambrox'] };
  assert.ok(hasNote(profile, 'Lychee') && hasNote(profile, 'ambroxan') && !hasNote(profile, 'Musk'));
  const catalogue = [
    { id: 'a', family: 'Fresh', topNotes: ['Litchi'], middleNotes: [], baseNotes: [] },
    { id: 'b', family: 'Fresh', topNotes: ['Lychee'], middleNotes: [], baseNotes: [] },
  ];
  const notes = noteCatalogue(catalogue);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].count, 2);
  assert.equal(scentsWithNote(catalogue, 'litchi').length, 2);
});

test('alias spellings resolve to one note with a real tier or flat, never undefined', () => {
  // Cedar/Cedarwood, Ambrox/Ambroxan and Litchi/Lychee are one note in the
  // taxonomy. The tier lookup once compared the raw spelling against the
  // canonical key, so 157 cedar scents rendered with no tier at all, and
  // the summary lookup in app.js found nothing for the alias spelling.
  const all = load('catalogue-all.json').fragrances;
  for (const alias of ['Cedar', 'Cedarwood', 'Ambrox', 'Litchi', 'Tiare']) {
    const scents = scentsWithNote(all, alias);
    assert(scents.length > 0, alias);
    assert(scents.every(row => ['top', 'middle', 'base', 'flat'].includes(row.tier)), alias);
    assert(scents.every(row => row.tiers.length > 0), alias);
  }
  assert.equal(scentsWithNote(all, 'Cedar').length, scentsWithNote(all, 'Cedarwood').length);
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /n\.key===noteKey\(selectedNote\)/);
  assert.doesNotMatch(app, /normalise\(selectedNote\)===n\.key/);
});

test('taste profile ignores wears dated after today', () => {
  const catalogue = [profile({ id: 'woody', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] })];
  const taste = tasteProfile({
    catalogue,
    collection: [record('woody')],
    journal: { ratings: {}, entries: [
      wear('rec-woody', 'woody'),
      wear('rec-woody', 'woody', { when: '2999-01-01T09:00:00' }),
      wear('rec-woody', 'woody', { when: 'not-a-date' }),
    ] },
    wishlist: [],
    now: new Date('2026-12-14T12:00:00'),
  });
  assert.equal(taste.counts.wears, 1);
});

test('taste basis counts only contributing wears and finds ratings on any bottle', () => {
  const catalogue = [profile({ id: 'woody', family: 'Woody', seasons: ['Winter'], baseNotes: ['Cedar'] })];
  const taste = tasteProfile({
    catalogue,
    collection: [record('woody'), record('woody', { id: 'rec-woody-2' })],
    journal: {
      ratings: { 'rec-woody-2': 5 },
      entries: [wear('rec-woody', 'woody'), wear('rec-gone', 'gone-scent')],
    },
    wishlist: [],
  });
  assert.equal(taste.counts.wears, 1);
  // The basis line says "owned bottles": a second bottle of the
  // same scent is a second bottle, even though it shapes the
  // profile once.
  assert.equal(taste.counts.owned, 2);
  assert.equal(taste.counts.profiles, 1);
  assert.equal(taste.counts.rated, 1);
  assert.equal(taste.topFamilies[0].score, 6); // 3 owned + 2 five stars + 1 wear
});

test('negative and non-finite limits never slice from the end', async () => {
  const { closestNoteMatches } = await import('../dist/search.mjs');
  const all = load('catalogue-all.json').fragrances;
  assert.deepEqual(noteCatalogue(all, { limit: -1 }), []);
  assert.deepEqual(scentsWithNote(all, 'Bergamot', { limit: -1 }), []);
  assert.deepEqual(relatedNotes(all, 'Bergamot', { limit: -1 }), []);
  assert.deepEqual(closestNoteMatches(all, ['Bergamot'], { limit: -1 }), []);
  assert.equal(closestNoteMatches(all, ['Bergamot'], { limit: NaN }).length, 6);
});

test('taste reads alias ratings, priority case and one season per name', () => {
  const profile = (id, extra = {}) => ({ id, name: id, brand: 'B', family: 'Woody',
    topNotes: ['Bergamot'], middleNotes: [], baseNotes: ['Musk'],
    seasons: ['Summer'], ...extra });
  const catalogue = [profile('a', { aliases: ['old-a', 'older-a'], seasons: ['Summer', 'SUMMER'] }),
    profile('b', { seasons: ['summer'] }), profile('c'), profile('d')];
  const taste = tasteProfile({ catalogue,
    collection: [{ id: 'r1', catalogueId: 'old-a', productType: 'fragrance' }],
    journal: { ratings: { 'older-a': 5 }, entries: [] },
    wishlist: [{ id: 'w1', catalogueId: 'b', priority: 'Top' }] });
  assert.equal(taste.counts.rated, 1, 'a rating under any alias counts');
  assert.deepEqual(taste.topSeasons.map(row => row.label), ['Summer']);
  assert.equal(taste.topSeasons[0].count, 2);
  // Duplicate ids count once in the notes index, and a pushed profile
  // is not hidden by the identity cache.
  const dup = [profile('a'), profile('a')];
  assert.equal(noteCatalogue(dup).find(row => row.key === 'musk').tiers.base, 1);
  const growing = [profile('a')];
  noteCatalogue(growing);
  growing.push(profile('b', { topNotes: ['Oud'], baseNotes: [] }));
  assert.ok(noteCatalogue(growing).some(row => row.key === 'oud'));
});

test('note search understands the canonical synonyms', () => {
  // Muguet is counted as Lily of the Valley and litchi as lychee
  // everywhere else, but searching those names in the notes
  // explorer found nothing.
  const catalogue = [
    { id: 'a', name: 'A', brand: 'B', topNotes: ['Lily of the Valley'], middleNotes: [], baseNotes: ['Lychee'] },
    { id: 'b', name: 'C', brand: 'B', topNotes: ['Muguet'], middleNotes: [], baseNotes: [] },
  ];
  assert.deepEqual(noteCatalogue(catalogue, { query: 'muguet' }).map(n => [n.note, n.count]),
    [['Lily of the Valley', 2]]);
  assert.deepEqual(noteCatalogue(catalogue, { query: 'litchi' }).map(n => n.note), ['Lychee']);
});

test('a season gap names the wishlist it also counted', () => {
  const winter = id => ({ id, name: id, brand: 'B', family: 'Woody',
    topNotes: ['Bergamot'], middleNotes: [], baseNotes: ['Cedar'], seasons: ['Winter'] });
  const catalogue = [winter('gap-a'), winter('gap-b'), winter('gap-c'),
    { ...winter('gap-summer'), seasons: ['Summer'] }];
  const taste = tasteProfile({ catalogue, collection: [], journal: null,
    wishlist: ['gap-a', 'gap-b', 'gap-c'].map((id, i) => ({ id: `w${i}`, catalogueId: id, priority: 'top' })) });
  const seasonGap = taste.gaps.find(gap => gap.kind === 'season');
  assert.ok(seasonGap, 'a summer gap is reported');
  assert.match(seasonGap.detail, /shelf or wishlist/);
});
