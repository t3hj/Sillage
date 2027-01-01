import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  emptySearchFilters, normaliseSearchFilters, activeFilterCount, facetOptions,
  searchCatalogue, sortProfiles, closestNoteMatches, strengthRank,
  matchExplanation,
} from '../dist/search.mjs';
import { searchSuggestions, suggestionsHtml } from '../dist/search-suggest.mjs';
import { mainAccords } from '../dist/accords.mjs';

const catalogue = JSON.parse(
  readFileSync(new URL('../dist/catalogue-all.json', import.meta.url))).fragrances;

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand One', concentration: 'Eau de Parfum',
  family: 'Woody', subfamily: 'Aromatic', topNotes: ['Bergamot'], middleNotes: ['Iris'],
  baseNotes: ['Vetiver'], seasons: ['Winter'], occasions: ['Work'], weather: ['Cold'],
  timeOfDay: ['Day'], vibes: ['Elegant'], longevity: 'Strong', sillage: 'Moderate',
  intensity: 'Strong', year: 2020, popularity: 10, ...over,
});
const alpha = profile();
const beta = profile({
  id: 'b', name: 'Beta', brand: 'Brand Two', concentration: 'Eau de Toilette',
  family: 'Citrus', subfamily: '', topNotes: ['Lemon'], middleNotes: ['Neroli'],
  baseNotes: ['Musk'], seasons: ['Summer'], occasions: ['Casual'], weather: ['Hot'],
  timeOfDay: ['Morning'], vibes: ['Fresh'], longevity: 'Light', sillage: 'Light',
  intensity: 'Moderate', year: 1999, popularity: 99,
});
const gamma = profile({
  id: 'c', name: 'Gamma', brand: 'Brand One', family: 'Floral', subfamily: 'Woody',
  topNotes: ['Bergamot'], middleNotes: ['Rose'], baseNotes: ['Musk'],
  seasons: ['Winter', 'Spring'], longevity: 'Not rated', sillage: 'Very Strong',
  year: undefined, popularity: undefined,
});
const pool = [alpha, beta, gamma];
const ids = rows => rows.map(f => f.id);

test('empty filters match everything and normalise repairs bad input', () => {
  assert.deepEqual(ids(searchCatalogue(pool, emptySearchFilters())), ['a', 'b', 'c']);
  const cleaned = normaliseSearchFilters({
    notes: [' Bergamot ', 'bergamot', 42, ''], noteMode: 'every', shelf: 'mine',
    verdict: 'adore', sort: 'random', minLongevity: 'Huge', yearFrom: 2025, yearTo: 2010,
    weather: 'Cold', occasion: 'Work',
  });
  assert.deepEqual(cleaned.notes, ['Bergamot']);
  assert.equal(cleaned.noteMode, 'any');
  assert.equal(cleaned.shelf, 'all');
  assert.equal(cleaned.verdict, '');
  assert.equal(cleaned.sort, 'curated');
  assert.equal(cleaned.minLongevity, '');
  assert.deepEqual([cleaned.yearFrom, cleaned.yearTo], [2010, 2025]);
  assert.deepEqual(cleaned.weather, ['Cold']);
  assert.deepEqual(cleaned.occasions, ['Work']);
  assert.deepEqual(normaliseSearchFilters(null), emptySearchFilters());
});

test('facets are OR within and AND across, counted from the catalogue', () => {
  assert.deepEqual(ids(searchCatalogue(pool, { brands: ['Brand One', 'Brand Two'] })), ['a', 'b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { brands: ['Brand One'], seasons: ['Summer'] })), []);
  assert.deepEqual(ids(searchCatalogue(pool, { brands: ['brand one'], seasons: ['Winter'] })), ['a', 'c']);
  // Family matches subfamily too: gamma is Floral with a Woody subfamily.
  assert.deepEqual(ids(searchCatalogue(pool, { families: ['Woody'] })), ['a', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { concentrations: ['Eau de Toilette'] })), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { vibes: ['Fresh'], timeOfDay: ['Morning'] })), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { weather: ['Cold'], occasions: ['Work'] })), ['a', 'c']);

  const facets = facetOptions(catalogue);
  assert.equal(facets.brands.reduce((sum, row) => sum + row.count, 0), catalogue.length);
  assert.equal(facets.families[0].value, 'Floral');
  assert.deepEqual(facets.seasons.map(row => row.value), ['Spring', 'Summer', 'Autumn', 'Winter']);
  assert.ok(facets.occasions.every(row => row.value !== 'Date')); // merged into Date Night
  assert.ok(facets.brands.every((row, i, rows) => i === 0 || rows[i - 1].value.localeCompare(row.value) <= 0));
});

test('notes match any or all, and excluded notes remove a scent', () => {
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot', 'Lemon'] })), ['a', 'b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot', 'Vetiver'], noteMode: 'all' })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot'], excludeNotes: ['Musk'] })), ['a']);
  // Synonyms share a canonical key: Ambrox finds Ambroxan.
  const ambroxan = profile({ id: 'd', baseNotes: ['Ambroxan'] });
  assert.deepEqual(ids(searchCatalogue([ambroxan], { notes: ['Ambrox'] })), ['d']);
});

test('minimum strength and year ranges exclude unknown values', () => {
  assert.equal(strengthRank('Not rated'), 0);
  assert.deepEqual(ids(searchCatalogue(pool, { minLongevity: 'Strong' })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { minSillage: 'Strong' })), ['c']);
  assert.deepEqual(ids(searchCatalogue(pool, { yearFrom: 2010 })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { yearTo: 2010 })), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { yearFrom: 1990, yearTo: 2025 })), ['a', 'b']);
});

test('shelf and verdict filters use the personal context', () => {
  const context = {
    ownedIds: new Set(['a']), wishlistIds: ['b'], saved: ['c'],
    verdicts: { a: { verdict: 'love', note: '' }, b: { verdict: 'dislike', note: '' } },
  };
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'owned' }, context)), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'not-owned' }, context)), ['b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'wishlist' }, context)), ['b']);
  assert.deepEqual(ids(searchCatalogue(pool, { shelf: 'saved' }, context)), ['c']);
  assert.deepEqual(ids(searchCatalogue(pool, { category: 'saved' }, context)), ['c']);
  assert.deepEqual(ids(searchCatalogue(pool, { verdict: 'love' }, context)), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { verdict: 'any' }, context)), ['a', 'b']);
  assert.deepEqual(ids(searchCatalogue(pool, { verdict: 'none' }, context)), ['c']);
});

test('sorts are deterministic with sensible fallbacks', () => {
  assert.deepEqual(ids(sortProfiles(pool, 'name')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'brand')), ['a', 'c', 'b']);
  assert.deepEqual(ids(sortProfiles(pool, 'popularity')), ['a', 'b', 'c']); // rank 10 before 99, unranked last
  assert.deepEqual(ids(sortProfiles(pool, 'newest')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'oldest')), ['b', 'a', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'longevity')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'sillage')), ['c', 'a', 'b']);
  assert.deepEqual(ids(sortProfiles(pool, 'curated', ['c', 'a'])), ['c', 'a', 'b']);
  assert.deepEqual(ids(searchCatalogue(pool, { sort: 'popularity' })), ['a', 'b', 'c']);
});

test('most popular means lowest source rank first on the real catalogue', () => {
  // popularity is a rank copied from the source (3 = Shalimar, near the
  // top; 1196 near the bottom), not a score. Descending order once put
  // the least popular ranked scent first.
  const ranked = sortProfiles(catalogue, 'popularity')
    .filter(f => Number.isFinite(f.popularity));
  assert.ok(ranked.length > 500);
  assert.ok(ranked[0].popularity < 10, `first ranked is ${ranked[0].id} at ${ranked[0].popularity}`);
  for (let i = 1; i < ranked.length; i += 1) {
    assert.ok(ranked[i].popularity >= ranked[i - 1].popularity);
  }
  const sorted = sortProfiles(catalogue, 'popularity');
  assert.ok(sorted.slice(ranked.length).every(f => !Number.isFinite(f.popularity)),
    'unranked profiles must follow every ranked one');
});

test('active filter count covers refine filters only', () => {
  assert.equal(activeFilterCount(emptySearchFilters()), 0);
  assert.equal(activeFilterCount({
    query: 'oud', category: 'woody', notes: ['Bergamot'], brands: ['Dior'],
    shelf: 'owned', verdict: 'love', minLongevity: 'Strong',
  }), 5);
});

test('closest note matches rank by coverage, then depth, and explain misses', () => {
  const deep = profile({ id: 'deep', name: 'Deep', topNotes: [], middleNotes: [], baseNotes: ['Bergamot', 'Vetiver'] });
  const shallow = profile({ id: 'shallow', name: 'Shallow', topNotes: ['Bergamot', 'Vetiver'], middleNotes: [], baseNotes: [] });
  const partial = profile({ id: 'partial', name: 'Partial', topNotes: [], middleNotes: [], baseNotes: ['Bergamot', 'Iris', 'Musk'] });
  const none = profile({ id: 'none', name: 'None', topNotes: ['Lemon'], middleNotes: [], baseNotes: [] });
  const found = closestNoteMatches([shallow, partial, none, deep],
    ['Bergamot', 'Vetiver', 'Oud'], { limit: 3 });
  assert.deepEqual(found.map(row => row.profile.id), ['deep', 'shallow', 'partial']);
  assert.deepEqual(found[0].matched, ['Bergamot', 'Vetiver']);
  assert.deepEqual(found[0].missing, ['Oud']);
  assert.equal(found[0].matchedCount, 2);
  assert.equal(found[0].total, 3);
  assert.ok(found[0].score > found[1].score);
  assert.deepEqual(closestNoteMatches(pool, []), []);
  assert.deepEqual(closestNoteMatches(pool, ['Bergamot'], { excludeIds: ['a', 'c'] }), []);
  // Real catalogue: every result genuinely carries its matched notes.
  const real = closestNoteMatches(catalogue, ['Bergamot', 'Vetiver', 'Oud', 'Iris'], { limit: 6 });
  assert.equal(real.length, 6);
  assert.ok(real.every(row => row.matchedCount >= 3));
  assert.deepEqual(closestNoteMatches(catalogue, ['Bergamot', 'Vetiver', 'Oud', 'Iris'], { limit: 6 })
    .map(row => row.profile.id), real.map(row => row.profile.id));
});

test('advanced search over the real catalogue stays consistent', () => {
  const winterStrong = searchCatalogue(catalogue, { seasons: ['Winter'], minLongevity: 'Strong' });
  assert.ok(winterStrong.length > 100);
  assert.ok(winterStrong.every(f => f.seasons.includes('Winter')
    && strengthRank(f.longevity) >= strengthRank('Strong')));
  const dior = searchCatalogue(catalogue, { brands: ['Dior'], query: 'sauvage' });
  assert.ok(dior.length > 0 && dior.every(f => f.brand === 'Dior'));
});

test('accord filters read main accords, not family labels', () => {
  // Alpha is woody-led; gamma has a Woody subfamily but is floral/musky-led.
  assert.deepEqual(ids(searchCatalogue(pool, { accords: ['woody'] })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { accords: ['Musky & powdery'] })), ['b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { accords: ['woody', 'musky'] })), ['a', 'b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { excludeAccords: ['musky'] })), ['a']);
  assert.deepEqual(ids(searchCatalogue(pool, { accords: ['woody'], excludeAccords: ['Woody'] })), []);
  // Labels, label words and single strings resolve; unknowns drop out.
  const cleaned = normaliseSearchFilters({
    accord: 'Sweet & gourmand', excludeAccords: ['leather', 'nonsense', 'smoky'], noteTier: 'sideways',
  });
  assert.deepEqual(cleaned.accords, ['sweet']);
  assert.deepEqual(cleaned.excludeAccords, ['smoky']);
  assert.equal(cleaned.noteTier, '');
  assert.equal(activeFilterCount({ accords: ['woody'], excludeAccords: ['smoky'], noteTier: 'base' }), 3);

  const facets = facetOptions(pool);
  assert.deepEqual(facets.accords.find(row => row.value === 'Musky & powdery'),
    { value: 'Musky & powdery', count: 2 });
  // Text search reaches main-accord labels too.
  assert.deepEqual(ids(searchCatalogue(pool, { query: 'powdery' })), ['b', 'c']);
});

test('note tier filter reads one pyramid position only', () => {
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot'], noteTier: 'top' })), ['a', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Bergamot'], noteTier: 'base' })), []);
  assert.deepEqual(ids(searchCatalogue(pool, { notes: ['Musk'], noteTier: 'base' })), ['b', 'c']);
  assert.deepEqual(ids(searchCatalogue(pool,
    { notes: ['Bergamot', 'Iris'], noteMode: 'all', noteTier: 'top' })), []);
  // A flat note list claims no position, so a tier filter cannot match it.
  const flat = profile({ id: 'flat', notesAreFlat: true, topNotes: [], middleNotes: ['Vanilla'], baseNotes: [] });
  assert.deepEqual(ids(searchCatalogue([flat], { notes: ['Vanilla'] })), ['flat']);
  assert.deepEqual(ids(searchCatalogue([flat], { notes: ['Vanilla'], noteTier: 'middle' })), []);
});

test('accord strength sort and match explanations', () => {
  assert.deepEqual(ids(sortProfiles(pool, 'accord', [], ['musky'])), ['b', 'c', 'a']);
  assert.deepEqual(ids(searchCatalogue(pool, { accords: ['musky'], sort: 'accord' })), ['b', 'c']);
  assert.deepEqual(ids(sortProfiles(pool, 'accord')), ['a', 'c', 'b']); // no accord picked: dominant accord share

  const why = matchExplanation(alpha, { accords: ['woody'], notes: ['Vetiver'] });
  assert.match(why, /Woody ~55% of computed accord profile \(Vetiver\)/);
  assert.match(why, /Vetiver in the dry-down/);
  assert.equal(matchExplanation(alpha, {}), '');
  const both = profile({ topNotes: ['Bergamot'], baseNotes: ['Bergamot'] });
  assert.match(matchExplanation(both, { notes: ['Bergamot'], noteTier: 'top' }), /in the opening/);
  assert.match(matchExplanation(both, { notes: ['Bergamot'] }), /in the dry-down/);
  const flat = profile({ notesAreFlat: true, topNotes: [], middleNotes: ['Vanilla'], baseNotes: [] });
  assert.match(matchExplanation(flat, { notes: ['Vanilla'] }), /position not given/);
});

test('accord search over the real catalogue matches the guides', () => {
  const woody = searchCatalogue(catalogue, { accords: ['woody'] });
  assert.equal(woody.length, 966); // Amberwood weighs as woody
  assert.ok(woody.every(f => mainAccords(f).some(row => row.accord === 'woody')));
  const noSmoky = searchCatalogue(catalogue, { excludeAccords: ['smoky'] });
  assert.ok(noSmoky.every(f => !mainAccords(f).some(row => row.accord === 'smoky')));
  assert.equal(facetOptions(catalogue).accords.find(row => row.value === 'Woody').count, 966);
  const ranked = searchCatalogue(catalogue, { accords: ['citrus'], sort: 'accord' });
  const share = f => mainAccords(f).find(row => row.accord === 'citrus').share;
  assert.ok(ranked.length > 100 && share(ranked[0]) >= share(ranked[ranked.length - 1]));
  const powdery = new Set(ids(searchCatalogue(catalogue, { query: 'powdery' })));
  assert.ok(catalogue.filter(f => mainAccords(f).some(row => row.accord === 'musky'))
    .every(f => powdery.has(f.id)));
  const baseVetiver = searchCatalogue(catalogue, { notes: ['Vetiver'], noteTier: 'base' });
  assert.ok(baseVetiver.length > 0 && baseVetiver.length
    < searchCatalogue(catalogue, { notes: ['Vetiver'] }).length);
  assert.ok(baseVetiver.every(f => !f.notesAreFlat
    && f.baseNotes.some(note => note.toLowerCase().includes('vetiver'))));
});

test('Explore wires accord, note-position and explanation controls', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /facetSelect\('accord','Accord',options\.accords,state\.accord/);
  assert.match(app, /facetSelect\('excludeAccord','Exclude accord',options\.accords/);
  assert.match(app, /aria-label="Note position"/);
  assert.match(app, /data-note-tier="\$\{value\}"/);
  assert.match(app, /aria-pressed="\$\{state\.noteTier===value\}"/);
  assert.match(app, /matchExplanation\(f,searchFiltersFromState\(\)\)/);
  assert.match(app, /noteTier:'',accord:'',excludeAccord:''/); // reset clears them
  assert.match(app, /Main accord: a fifth or more of the computed profile/);
});

test('zero-result search suggests catalogue words that actually find scents', () => {
  const sauvage = profile({ id: 's', name: 'Sauvage', brand: 'Dior' });
  const rows = searchSuggestions([sauvage, ...pool], 'sovage');
  assert.equal(rows[0].query, 'sauvage');
  assert.equal(rows[0].from, 'sovage');
  assert(searchCatalogue([sauvage, ...pool], { query: rows[0].query }).length > 0);
  // A correctly spelled word and a hopeless query suggest nothing.
  assert.deepEqual(searchSuggestions(pool, 'alpha'), []);
  assert.deepEqual(searchSuggestions(pool, 'zzzzqq'), []);
  assert.deepEqual(searchSuggestions([], 'sovage'), []);
  assert.deepEqual(searchSuggestions(pool, ''), []);
  // Multi-word queries keep the words that were right.
  const multi = searchSuggestions([sauvage, ...pool], 'dior sovage');
  assert.equal(multi[0].query, 'dior sauvage');
  // A note word one edit away must not outrank the name two edits
  // away: in the real catalogue "sovage" offered lovage and sage
  // before Sauvage.
  const lovage = profile({ id: 'l', name: 'Alpha', brand: 'House',
    topNotes: ['Lovage'], middleNotes: ['Sage'], baseNotes: ['Musk'] });
  assert.equal(searchSuggestions([sauvage, lovage], 'sovage')[0].query, 'sauvage');
  // And the app must offer it beside the handful of wrong hits a typo
  // returns, not only on an empty page.
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /values\.length<=3&&state\.query/);
});

test('search is word-prefix, not substring, and covers facet fields', () => {
  const idsFor = query => searchCatalogue(catalogue, { query }).map(f => f.id);
  // "sage" must not find Sauvage; "oud" must not find cloud/loud names.
  assert(!searchCatalogue(catalogue, { query: 'sage' }).some(f => /sauvage/i.test(f.name)));
  assert(idsFor('bergam').length > 100, 'partial words still match as you type');
  assert(idsFor('no5').length > 0, 'compact letter+digit finds N°5');
  assert(idsFor('santal33').length > 0);
  assert(idsFor('winter').length > 100, 'season tags are searchable');
  assert(idsFor('date night').length > 100, 'occasion tags are searchable');
  assert(idsFor('edt').length > 100, 'concentration abbreviations are searchable');
  const year2015 = searchCatalogue(catalogue, { query: '2015' });
  assert(year2015.length > 0 && year2015.every(f => f.year === 2015
    || `${f.brand} ${f.name}`.includes('2015')), 'years match exactly, never one edit away');
});

test('search finds the labels the app shows, not only source spellings', () => {
  // Oriental profiles display as Amber everywhere, but the search text
  // carried only the source word: "amber" missed 172 of the 335
  // Oriental-labelled profiles while "oriental" found scents the UI
  // never calls that. Note synonyms split the same way: "cedarwood"
  // found 371 of the 528 profiles carrying the note, "lychee" 53 of
  // 54, and muguet and lily of the valley each found only their own
  // spelling of one note.
  const idsFor = query => new Set(searchCatalogue(catalogue, { query }).map(f => f.id));
  const amber = idsFor('amber');
  for (const f of catalogue) {
    if (f.family === 'Oriental' || f.subfamily === 'Oriental') {
      assert.ok(amber.has(f.id), `${f.id} displays as Amber but "amber" misses it`);
    }
  }
  const carries = key => catalogue.filter(f => [...f.topNotes, ...f.middleNotes, ...f.baseNotes]
    .some(note => note.toLowerCase() === key));
  for (const [query, spellings] of [['cedarwood', ['cedar', 'cedarwood']],
    ['lychee', ['lychee', 'litchi']], ['muguet', ['muguet', 'lily of the valley']],
    ['lily of the valley', ['muguet', 'lily of the valley']],
    ['cacao', ['cacao', 'cocoa']], ['cocoa', ['cacao', 'cocoa']],
    ['ambrette seeds', ['ambrette', 'ambrette seeds']],
    ['juniper berry', ['juniper', 'juniper berry']]]) {
    const found = idsFor(query);
    for (const spelling of spellings) {
      for (const f of carries(spelling)) {
        assert.ok(found.has(f.id), `"${query}" misses ${f.id} (${spelling})`);
      }
    }
  }
});

test('closest note matches respect the selected pyramid tier', () => {
  const pool = [
    profile({ id: 'base-hit', topNotes: [], middleNotes: [], baseNotes: ['Iris'] }),
    profile({ id: 'heart-hit', topNotes: [], middleNotes: ['Iris'], baseNotes: [] }),
    profile({ id: 'flat-hit', topNotes: [], middleNotes: ['Iris'], baseNotes: [], notesAreFlat: true }),
  ];
  const base = closestNoteMatches(pool, ['Iris', 'Vanilla'], { noteTier: 'base' });
  assert.deepEqual(base.map(row => row.profile.id), ['base-hit']);
  const anywhere = closestNoteMatches(pool, ['Iris', 'Vanilla']);
  assert.equal(anywhere.length, 3);
});

test('brand and family facet counts promise what the filter delivers', () => {
  // Source spellings split houses (Dolce & Gabbana / Dolce&Gabbana) and
  // the family filter matches subfamily too; exact-string counts once
  // understated Floral by 323 against its own result list.
  const facets = facetOptions(catalogue);
  for (const row of facets.brands) {
    assert.equal(searchCatalogue(catalogue, { brands: [row.value] }).length, row.count,
      `brand ${row.value}`);
  }
  for (const row of facets.families) {
    assert.equal(searchCatalogue(catalogue, { families: [row.value] }).length, row.count,
      `family ${row.value}`);
  }
  const split = facetOptions([
    profile({ id: 'x', brand: 'Dolce & Gabbana' }),
    profile({ id: 'y', brand: 'Dolce&Gabbana' }),
    profile({ id: 'z', brand: 'Dolce&Gabbana' }),
  ]);
  assert.deepEqual(split.brands, [{ value: 'Dolce&Gabbana', count: 3 }]);
});

test('Oriental and Amber are one Amber family facet, count matching the filter', () => {
  const facets = facetOptions(catalogue);
  assert.equal(facets.families.filter(row => row.value === 'Amber').length, 1);
  assert.equal(facets.families.some(row => row.value === 'Oriental'), false);
  const amber = facets.families.find(row => row.value === 'Amber');
  assert.equal(searchCatalogue(catalogue, { families: ['Amber'] }).length, amber.count);
  assert.equal(searchCatalogue(catalogue, { families: ['Oriental'] }).length, amber.count);
});

test('a query ranks the scent it names first, not fuzzy or note matches', () => {
  // Curated order alone put Burberry Hero (one edit from "herod") above
  // Herod itself, note matches above Green Irish Tweed, and Baccarat
  // Rouge 540 above N°5 for "n°5".
  const first = query => searchCatalogue(catalogue, { query })[0];
  assert.equal(first('herod').name, 'Herod');
  assert.equal(first('green irish').name, 'Green Irish Tweed');
  assert.equal(first('n°5').name, 'N°5');
  assert.equal(first('9pm').name, '9 PM');
  assert.equal(first('oud wood').name, 'Oud Wood');
  assert.equal(first('sauvage').name, 'Sauvage');
  // Brand-and-name is exact too: it once tied with the flanker whose
  // name extends it and lost the popularity tie-break (65 of 2,097
  // brand-and-name searches opened on a different scent).
  assert.equal(first('dior sauvage').name, 'Sauvage');
  assert.equal(first('creed aventus').name, 'Aventus');
  assert.equal(first('mugler angel').name, 'Angel');
  assert.equal(first('montblanc explorer').name, 'Explorer');
  // A name repeating its brand must not outrank the exact profile:
  // "byredo animalique" opened on Animalique Byredo, "joop homme"
  // on Joop Homme, each scoring the brand word as a name word.
  assert.equal(first('byredo animalique').id, 'byredo-animalique');
  assert.equal(first('joop homme').id, 'joop-homme-edt');
  assert.equal(first('versace eros eau de toilette').id, 'versace-eros-eau-de-toilette');
  const lhomme = searchCatalogue(catalogue, { query: "l'homme" }).slice(0, 3);
  assert.ok(lhomme.every(f => /l.?homme/i.test(f.name)), lhomme.map(f => f.name).join());
  // No query keeps curated order; an explicit sort still wins.
  assert.equal(searchCatalogue(catalogue, {})[0].id, catalogue[0].id);
  const byName = searchCatalogue(catalogue, { query: 'herod', sort: 'name' });
  assert.equal(byName[0].name, 'Hero Eau de Parfum');
});

test('facet counts reflect the other active filters, not catalogue totals', () => {
  // With "dior" typed, Brand offered "Afnan (54)" and choosing it
  // dead-ended at zero. Counts now promise what choosing delivers
  // under everything else that is active; excluded values stay at 0.
  const dior = facetOptions(catalogue, { query: 'dior' });
  assert.equal(dior.brands.find(row => row.value === 'Afnan').count, 0);
  assert.equal(dior.brands.find(row => row.value === 'Dior').count,
    searchCatalogue(catalogue, { query: 'dior', brands: ['Dior'] }).length);
  const woody = facetOptions(catalogue, { families: ['Woody'] });
  assert.equal(woody.brands.find(row => row.value === 'Armaf').count,
    searchCatalogue(catalogue, { families: ['Woody'], brands: ['Armaf'] }).length);
  // A field's own selection does not shrink its own counts, so the
  // user can still see (and switch to) the alternatives.
  assert.equal(woody.families.find(row => row.value === 'Floral').count,
    facetOptions(catalogue).families.find(row => row.value === 'Floral').count);
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /facetOptions\(catalogue,searchFiltersFromState\(\),searchContext\(\)\)/);
  assert.match(app, /refreshFacetCounts\(\)/);
});

test('sort labels disclose computed, estimated and sparse inputs', async () => {
  const { sortOptions } = await import('../dist/search.mjs');
  const labels = Object.fromEntries(sortOptions);
  assert.match(labels.accord, /computed/);
  assert.match(labels.longevity, /mostly estimated/);
  assert.match(labels.sillage, /mostly estimated/);
  assert.match(labels.newest, /year known for few/);
  assert.match(labels.oldest, /year known for few/);
});

test('accord-word searches rank main-accord scents above vibe-only matches', () => {
  const vibeOnly = profile({ id: 'vibe', name: 'Alpha', vibes: ['Spicy'],
    topNotes: ['Bergamot'], middleNotes: ['Iris'], baseNotes: ['Musk'] });
  const mainSpicy = profile({ id: 'main', name: 'Beta', family: 'Amber',
    topNotes: ['Cardamom'], middleNotes: ['Cinnamon'], baseNotes: ['Pepper'] });
  const results = searchCatalogue([vibeOnly, mainSpicy], { query: 'spicy' });
  assert.deepEqual(ids(results), ['main', 'vibe']);
});

test('raw slim profiles and junk shapes read as empty, never crash search', () => {
  // The shipped slim index carries guidance as bitmask numbers; the app
  // expands them, but facet tallying a raw profile used to throw.
  const raw = profile({ seasons: 13, occasions: 151, weather: 39, timeOfDay: 7, vibes: 147 });
  const facets = facetOptions([raw, alpha], {});
  assert.deepEqual(facets.seasons, [{ value: 'Winter', count: 1 }]);
  assert.equal(searchCatalogue([raw], { seasons: ['Winter'] }).length, 0);
  const stringTier = profile({ id: 's', topNotes: 'Vanilla', middleNotes: null });
  assert.equal(matchExplanation(stringTier, { notes: ['Vanilla'] }), '');
  assert.deepEqual(closestNoteMatches([stringTier], ['Vanilla']), []);
  assert.deepEqual(ids(sortProfiles(
    [profile({ id: 'y1', year: 'unknown' }), profile({ id: 'y2', year: 2020 })], 'newest')),
    ['y2', 'y1']);
  assert.deepEqual(ids(sortProfiles(pool, 'curated', 'not-a-list')), ['a', 'b', 'c']);
  assert.equal(searchCatalogue(pool, {}, null).length, 3);
});

test('an in-place note edit cannot hide behind a cache fingerprint', () => {
  const edited = profile({ id: 'edit', topNotes: ['Vanilla,Musk'] });
  assert.equal(searchCatalogue([edited], { notes: ['Vanilla'] }).length, 0);
  edited.topNotes = ['Vanilla', 'Musk'];
  assert.equal(searchCatalogue([edited], { notes: ['Vanilla'] }).length, 1);
});

test('facet counts merge the spellings the filter merges', () => {
  const pool = [
    profile({ id: 'x', seasons: ['Summer'], vibes: ['Fresh'], concentration: 'Eau de Parfum' }),
    profile({ id: 'y', seasons: ['SUMMER'], vibes: ['fresh'], concentration: 'eau de parfum' }),
  ];
  const facets = facetOptions(pool);
  assert.deepEqual(facets.seasons, [{ value: 'Summer', count: 2 }]);
  assert.equal(facets.vibes.length, 1);
  assert.equal(facets.vibes[0].count, 2);
  assert.equal(facets.concentrations.length, 1);
  assert.equal(facets.concentrations[0].count,
    searchCatalogue(pool, { concentrations: [facets.concentrations[0].value] }).length);
});

test('search suggestions stand on junk catalogue rows and options', () => {
  assert.deepEqual(searchSuggestions([null, 42, {}], 'sovage'), []);
  assert.deepEqual(searchSuggestions([], 'sovage', null), []);
});

test('a spelled-out concentration ranks its own edition first', () => {
  // "dior sauvage eau de toilette" opened on Eau Sauvage: the
  // concentration phrase scored as name words ("eau" in the name
  // beat the edition actually named). The phrase is a concentration,
  // so it scores against the concentration field, not the name.
  const first = query => searchCatalogue(catalogue, { query })[0];
  assert.equal(first('dior sauvage eau de toilette').id, 'dior-sauvage-edt');
  assert.equal(first('dior sauvage eau de parfum').name, 'Sauvage Eau de Parfum');
  assert.equal(first('dior eau sauvage').name, 'Eau Sauvage');
});

test('a concentration abbreviation ranks its own concentration first', () => {
  // "edt" opened on Esprit du Tigre (Eau de Parfum): its name
  // initials spell EDT and scored as an alias, while a real Eau de
  // Toilette scored nothing for the abbreviation itself. Same trap
  // for "edp" (Eau De Pamplemousse Rose, no concentration listed)
  // and "edc" (Eau de Campagne). The abbreviation is a concentration
  // claim, so it scores against the concentration field.
  const first = query => searchCatalogue(catalogue, { query })[0];
  assert.equal(first('edt').concentration, 'Eau de Toilette');
  assert.equal(first('edp').concentration, 'Eau de Parfum');
  assert.equal(first('edc').concentration, 'Eau de Cologne');
  assert.equal(first('sauvage edt').id, 'dior-sauvage-edt');
  // Eau de Parfum Intense is an EDP for search purposes: "edp"
  // missed the one profile listed that way entirely.
  assert.ok(searchCatalogue(catalogue, { query: 'edp' })
    .some(f => f.concentration === 'Eau de Parfum Intense'));
});

test('house initials find the house, not only ids that spell them', () => {
  // "PDM Layton" and "TF Noir Extreme" found nothing: YSL/MFK/TF
  // only worked where the profile id happened to carry the
  // abbreviation. The house initials are searchable text.
  const first = query => searchCatalogue(catalogue, { query })[0];
  assert.equal(first('pdm layton').id, 'parfums-de-marly-layton');
  assert.equal(first('tf noir extreme').id, 'tom-ford-noir-extreme');
  assert.equal(first('cdg wonderwood').id, 'comme-des-garcons-wonderwood');
  assert.ok(searchCatalogue(catalogue, { query: 'pdm' }).length > 1);
});


test('a word still being typed gets no did-you-mean correction', () => {
  // "layt" already opens on Layton by prefix, yet the suggestion
  // slot offered "lait" beside it; "pegasu" offered legasi/peau.
  // A prefix of a catalogue word is not a typo.
  assert.deepEqual(searchSuggestions(catalogue, 'layt'), []);
  assert.deepEqual(searchSuggestions(catalogue, 'pegasu'), []);
  assert.equal(searchSuggestions(catalogue, 'sovage')[0].query, 'sauvage');
});

test('ampersand houses, number words and name initials are searchable', () => {
  // "dolce and gabbana" found 2 of the house's 28 scents (only names
  // spelling Dolce&Gabbana), "d&g light blue" found the two D & G
  // flankers and not Light Blue, "one million" missed 1 Million,
  // and the shelf shorthand BR540 / ADG / N5 found nothing at all.
  const first = query => searchCatalogue(catalogue, { query })[0];
  const all = query => searchCatalogue(catalogue, { query });
  assert.equal(all('dolce and gabbana').length, all('dolce & gabbana').length);
  assert.equal(first('d&g light blue').name, 'Light Blue');
  assert.ok(all('one million').some(f => f.name === '1 Million'));
  assert.ok(all('1 million').some(f => f.name === 'One Million'));
  assert.equal(first('br540').name, 'Baccarat Rouge 540');
  assert.equal(first('adg').name, 'Acqua di Giò');
  assert.equal(first('chanel n5').name, 'N°5');
  assert.equal(first('chanel n 5').name, 'N°5');
});

test('the scent named ranks first whatever order the words arrive in', () => {
  // "aventus creed" opened on Aventus for Her, "sauvage dior" on
  // Eau Sauvage and "le male jpg" on Le Male Le Parfum: exactness
  // only counted brand-then-name phrase order.
  const first = query => searchCatalogue(catalogue, { query })[0];
  assert.equal(first('aventus creed').name, 'Aventus');
  assert.equal(first('sauvage dior').name, 'Sauvage');
  assert.equal(first('le male jpg').name, 'Le Male');
  assert.equal(first('light blue dolce').name, 'Light Blue');
});

test('suggestions notice a profile added to the same catalogue array', () => {
  const catalogue = [{ id: 'sug-a', name: 'Sauvage', brand: 'Dior', family: 'Aromatic',
    topNotes: ['Bergamot'], middleNotes: [], baseNotes: [] }];
  assert.deepEqual(searchSuggestions(catalogue, 'laytn'), []);
  catalogue.push({ id: 'sug-b', name: 'Layton', brand: 'Parfums de Marly', family: 'Woody',
    topNotes: ['Apple'], middleNotes: [], baseNotes: [] });
  assert.deepEqual(searchSuggestions(catalogue, 'laytn').map(s => s.query), ['layton']);
});

test('an empty result blames filters, not the query, when filters hide it', () => {
  // Searching "sauvage" with a Summer filter set found nothing and
  // the empty state said the scent may be unlisted and offered to
  // add it manually — a duplicate of a listed bottle. When filters
  // are active the copy must say they may be hiding the match.
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /\(count\|\|state\.category!=='all'\)\?'Your filters may be hiding it/);
});

test('a wrong-brand search suggests dropping the word that blocks it', () => {
  // "armaf 9pm" (9 PM is Afnan) and "dior aventus" found nothing and
  // earned no suggestion: every word is spelled right, so the typo
  // corrector stays silent. Dropping one word finds the scent; the
  // suggestion must say that is what it does, and prefer the drop
  // that lands nearest the scent over the whole wrong house.
  const rows = searchSuggestions(catalogue, 'armaf 9pm');
  assert.equal(rows[0].query, '9pm');
  assert.equal(rows[0].dropped, 'armaf');
  assert.equal(searchSuggestions(catalogue, 'dior aventus')[0].query, 'aventus');
  assert.match(suggestionsHtml(catalogue, 'armaf 9pm', s => s),
    /Try just “9pm”\?/);
  // A typo correction still wins over dropping a word, and a query
  // that already finds scents gets no drop suggestion.
  assert.equal(searchSuggestions(catalogue, 'dior sovage')[0].query, 'dior sauvage');
  assert.deepEqual(searchSuggestions(catalogue, 'dior sauvage'), []);
});
