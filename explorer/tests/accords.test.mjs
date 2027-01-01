import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accordBars, accordSummary, accordForNote, accordForSubfamily, accordLabels, accordIds, mainAccords, mainAccordShare } from '../dist/accords.mjs';

const catalogue = JSON.parse(
  readFileSync(new URL('../dist/catalogue-all.json', import.meta.url))).fragrances;

const profile = (over = {}) => ({
  id: 'a', name: 'Alpha', brand: 'Brand', family: '', subfamily: '',
  topNotes: [], middleNotes: [], baseNotes: [], vibes: [], ...over,
});

test('a note belongs to one accord, longest stem wins', () => {
  assert.equal(accordForNote('Bergamot'), 'citrus');
  assert.equal(accordForNote('Orange Blossom'), 'floral'); // not citrus orange
  assert.equal(accordForNote('Birch Tar'), 'smoky'); // not woody birch
  assert.equal(accordForNote('Fig Leaf'), 'green'); // not fruity fig
  assert.equal(accordForNote('Ambrox'), 'musky'); // synonym of ambroxan
  assert.equal(accordForNote('Rosewood'), 'woody'); // a wood, not a rose
  assert.equal(accordForNote('Red berries'), 'fruity'); // plural of berry
  assert.equal(accordForNote('Cocoa'), 'sweet'); // not only cacao
  assert.equal(accordForNote('Palo Santo'), 'woody');
  assert.equal(accordForNote('Verbena'), 'citrus');
  assert.equal(accordForNote('Papaya'), 'fruity');
  assert.equal(accordForNote('Bluebell'), 'floral');
  assert.equal(accordForNote('Kulfi'), 'sweet');
  assert.equal(accordForNote('White Linen'), 'musky');
  assert.equal(accordForNote('Solar Notes'), 'musky'); // warm skin, like solar salicylate
  // Names that merely contain a stem of another accord.
  assert.equal(accordForNote('Honeysuckle'), 'floral'); // not honey
  assert.equal(accordForNote('Clover'), 'green'); // not clove
  assert.equal(accordForNote('Gunpowder'), 'smoky'); // not powder
  assert.equal(accordForNote('Pittosporum'), 'floral'); // not rum
  assert.equal(accordForNote('Litsea'), 'citrus'); // not sea
  assert.equal(accordForNote('Cotton Candy'), 'sweet'); // not cotton
  assert.equal(accordForNote('Fireplace Accord'), 'smoky'); // not fir
  assert.equal(accordForNote('Sweet Pea'), 'floral');
  assert.equal(accordForNote('Tobacco Flower'), 'floral');
  assert.equal(accordForNote('Raspberry Blossom'), 'floral');
  assert.equal(accordForNote('Green Apple'), 'fruity');
  assert.equal(accordForNote('Olive Wood'), 'woody');
  assert.equal(accordForNote('Woody Musk'), 'musky');
  assert.equal(accordForNote('Gingerbread'), 'sweet'); // a bake, not ginger
  assert.equal(accordForNote('Rosehip'), 'fruity'); // the fruit, not the flower
  // Sage filed green while clary sage filed aromatic: one herb, two
  // accord families, two motifs. Amberwood is a woody synthetic the
  // amber stem outranked; wintergreen only contains "green".
  assert.equal(accordForNote('Sage'), 'aromatic');
  assert.equal(accordForNote('Clary Sage'), 'aromatic');
  assert.equal(accordForNote('Amberwood'), 'woody');
  assert.equal(accordForNote('Wintergreen'), 'aromatic');
  assert.equal(accordForNote('Green Watery Accord'), 'aquatic');
  assert.equal(accordForNote('Lemon sorbet'), 'sweet'); // a dessert, not a citrus
  assert.equal(accordForNote('Unobtainium'), null);
  assert.equal(accordForNote(''), null);
});

test('bars weigh pyramid depth and count a note once at its deepest tier', () => {
  const bars = accordBars(profile({
    topNotes: ['Bergamot', 'Musk'],
    middleNotes: ['Rose'],
    baseNotes: ['Musk', 'Cedarwood'],
  }));
  const byAccord = Object.fromEntries(bars.map(row => [row.accord, row]));
  assert.equal(byAccord.citrus.score, 1); // opening
  assert.equal(byAccord.floral.score, 2); // heart
  assert.equal(byAccord.musky.score, 3); // base, not 1 + 3
  assert.equal(byAccord.woody.score, 3);
  assert.deepEqual(byAccord.musky.notes, ['Musk']);
  const shareTotal = bars.reduce((sum, row) => sum + row.share, 0);
  assert.ok(Math.abs(shareTotal - 1) < 0.01);
  assert.equal(bars[0].share, Math.max(...bars.map(row => row.share)));
});

test('family, subfamily and accord vibes add signal; character vibes do not', () => {
  const bars = accordBars(profile({
    family: 'Woody', subfamily: 'Spicy', vibes: ['Sweet', 'Elegant', 'Sexy'],
  }));
  const byAccord = Object.fromEntries(bars.map(row => [row.accord, row.score]));
  assert.deepEqual(byAccord, { woody: 3, spicy: 2, sweet: 1.5 });
  assert.deepEqual(accordBars(profile()), []);
  assert.deepEqual(accordBars(null), []);
  assert.equal(accordSummary(profile()), '');
});

test('a subfamily files under its head word, not its longest word', () => {
  assert.equal(accordForSubfamily('Marine woody'), 'woody');
  assert.equal(accordForSubfamily('Vanilla Amber'), 'amber');
  assert.equal(accordForSubfamily('Fresh Spicy'), 'spicy');
  assert.equal(accordForSubfamily('Woody Aromatic'), 'aromatic');
  assert.equal(accordForSubfamily('Fruity woods'), 'woody');
  assert.equal(accordForSubfamily('Spiced amber'), 'amber');
  // Family names as subfamilies map as families do. Oriental displayed
  // as Amber everywhere else but weighed nothing as a subfamily.
  assert.equal(accordForSubfamily('Oriental'), 'amber');
  assert.equal(accordForSubfamily('Chypre'), 'woody');
  assert.equal(accordForSubfamily('Fougère'), 'aromatic');
  assert.equal(accordForSubfamily('Musk'), 'musky');
  assert.equal(accordForSubfamily('Not supplied'), null);
  assert.equal(accordForSubfamily(''), null);
  assert.equal(accordForSubfamily(undefined), null);
});

test('summary names the leading accords with shares', () => {
  const summary = accordSummary(profile({
    family: 'Gourmand', baseNotes: ['Vanilla', 'Tonka Bean'], topNotes: ['Bergamot'],
  }));
  assert.match(summary, /^Sweet & gourmand ~\d*[05]% · Citrus ~\d*[05]%$/);
});

test('every catalogue profile gets deterministic accord bars', () => {
  for (const scent of catalogue) {
    const bars = accordBars(scent);
    assert.ok(bars.length >= 1 && bars.length <= 6, scent.id);
    assert.ok(bars.every(row => accordLabels[row.accord] === row.label
      && row.share > 0 && row.share <= 1), scent.id);
    for (let i = 1; i < bars.length; i++) {
      assert.ok(bars[i - 1].score >= bars[i].score, scent.id);
    }
  }
  const sample = catalogue.slice(0, 50);
  assert.deepEqual(sample.map(f => accordBars(f)), sample.map(f => accordBars(f)));
});

test('main accords are the bars at or over a fifth of the profile', () => {
  assert.equal(mainAccordShare, 0.2);
  assert.equal(accordIds.length, 12);
  const scent = profile({ family: 'Woody', baseNotes: ['Cedarwood', 'Vetiver'], topNotes: ['Bergamot'] });
  const main = mainAccords(scent);
  assert.ok(main.length >= 1 && main.every(row => row.share >= mainAccordShare));
  assert.equal(main[0].accord, 'woody');
  assert.deepEqual(mainAccords(profile()), []);
  // Real catalogue: counts match the accord guides' threshold reading.
  const woody = catalogue.filter(f => mainAccords(f).some(row => row.accord === 'woody'));
  assert.equal(woody.length, 966); // Amberwood weighs as the woody synthetic it is
});

test('bars are cached per profile but recompute after an edit', () => {
  const scent = profile({ baseNotes: ['Vanilla'] });
  const first = accordBars(scent);
  first[0].notes.push('Poison');
  assert.deepEqual(accordBars(scent)[0].notes, ['Vanilla']); // caller edits do not stick
  scent.baseNotes = ['Cedarwood'];
  assert.equal(accordBars(scent)[0].accord, 'woody');
  scent.baseNotes = []; scent.topNotes = ['Cedarwood'];
  assert.equal(accordBars(scent)[0].score, 1); // moving tier recomputes too
  scent.family = 'Citrus';
  assert.ok(accordBars(scent).some(row => row.accord === 'citrus'));
});

test('a main accord is always backed by a listed note', () => {
  const all = JSON.parse(readFileSync(new URL('../dist/catalogue-all.json', import.meta.url))).fragrances;
  for (const f of all) {
    assert.ok(mainAccords(f).every(row => row.notes.length > 0), f.id);
  }
  // Family weight alone still shows in the bars, but is not a main accord.
  const familyOnly = profile({ family: 'Citrus', topNotes: ['Cypriol'], middleNotes: [], baseNotes: [] });
  assert.ok(accordBars(familyOnly).some(row => row.accord === 'citrus'));
  assert.ok(!mainAccords(familyOnly).some(row => row.accord === 'citrus'));
  for (const [note, accord] of [['Muguet', 'floral'], ['Orris', 'floral'], ['Lavandin', 'aromatic'],
    ['Cypriol', 'woody'], ['Pomegranate', 'fruity'], ['Ambrofix', 'musky'], ['Coumarin', 'sweet'],
    ['Carrot seed', 'woody'], ['Daisy', 'floral'], ['Brandy', 'sweet'],
    ['Kalamansi', 'citrus'], ['Dill', 'aromatic'], ['Calypsone', 'aquatic']]) {
    assert.equal(accordForNote(note), accord, note);
  }
  // An unmapped note is silently dropped from the accord bars, the
  // accord filter and the note motif, so the tail stays filed: every
  // shipped note maps, Solar Notes included (warm skin, with the
  // solar salicylate it already sat beside in the musky stems).
  const unmapped = [...new Set(all.flatMap(f =>
    [...f.topNotes, ...f.middleNotes, ...f.baseNotes]))]
    .filter(note => !accordForNote(note));
  assert.deepEqual(unmapped, []);
});

test('malformed profile shapes do not crash the bars', () => {
  assert.deepEqual(accordBars(profile({ vibes: 'Sweet' })), []);
  assert.deepEqual(accordBars(profile({ topNotes: 'Bergamot' })), []);
  assert.equal(accordBars(profile({ subfamily: 7, baseNotes: ['Vanilla'] }))[0].accord, 'sweet');
  const two = profile({ baseNotes: ['Vanilla', 'Cedarwood'] });
  assert.deepEqual(accordBars(two, { limit: -1 }), []);
  assert.equal(accordBars(two, { limit: NaN }).length, 2);
});

test('tiny accord shares read as under five, compound notes file true', async () => {
  const { accordShareLabel } = await import('../dist/accords.mjs');
  assert.equal(accordShareLabel(0.01), '<5%');
  assert.equal(accordShareLabel(0.024), '<5%');
  assert.equal(accordShareLabel(0.37), '~35%');
  // Never "~NaN%" or "~200%" on a profile, whatever the weights did.
  assert.equal(accordShareLabel(NaN), '<5%');
  assert.equal(accordShareLabel(-1), '<5%');
  assert.equal(accordShareLabel(2), '~100%');
  assert.equal(accordForNote('Peppermint'), 'green');
  assert.equal(accordForNote('Orange Flower'), 'floral');
  assert.equal(accordForNote('Rain Notes'), 'aquatic');
});

test('accord bars refresh after an in-place note edit', () => {
  const edited = { family: 'Woody', subfamily: '', vibes: [],
    topNotes: ['Vanilla,Musk'], middleNotes: [], baseNotes: [] };
  assert.deepEqual(accordBars(edited).find(row => row.accord === 'sweet').notes,
    ['Vanilla,Musk']);
  edited.topNotes = ['Vanilla', 'Musk'];
  assert.deepEqual(accordBars(edited).find(row => row.accord === 'musky').notes, ['Musk']);
});

test('accord shares sum to the whole profile, not past it', async () => {
  const { readFileSync } = await import('node:fs');
  const { expandGuidance } = await import('../dist/engine.mjs');
  const catalogue = JSON.parse(readFileSync(
    new URL('../dist/catalogue-index.json', import.meta.url), 'utf8'))
    .fragrances.map(expandGuidance);
  for (const profile of catalogue) {
    const bars = accordBars(profile, { limit: 12 });
    if (!bars.length) continue;
    const sum = bars.reduce((total, row) => total + row.share, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${profile.id} shares sum to ${sum}`);
  }
});
