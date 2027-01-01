import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compareHash, parseCompareHash, noteOverlap, compareSummary,
  compareLeaders, rowDiffers, comparePickerResults,
} from '../dist/compare.mjs';

const scent = (id, over = {}) => ({
  id, name: id, brand: 'Brand', family: 'Woody', subfamily: '',
  topNotes: ['Bergamot'], middleNotes: ['Lavender'], baseNotes: ['Cedar'],
  seasons: ['Spring'], occasions: ['Work'], weather: ['Cool'], vibes: [],
  longevity: 'Moderate', sillage: 'Moderate', intensity: 'Moderate', ...over,
});

test('comparison links round-trip and drop unknown, repeated or extra ids', () => {
  const catalogue = [scent('a-one'), scent('b-two'), scent('c-three'), scent('d-four')];
  assert.equal(compareHash(['a-one', 'b-two']), '#compare=a-one,b-two');
  assert.equal(compareHash([]), '#compare');
  // A repeated id must not waste one of the three slots.
  assert.equal(compareHash(['a-one', 'a-one', 'b-two', 'c-three']), '#compare=a-one,b-two,c-three');
  assert.deepEqual(parseCompareHash('#compare=a-one,b-two', catalogue),
    { view: 'compare', ids: ['a-one', 'b-two'] });
  assert.deepEqual(parseCompareHash('#compare=a-one,a-one,missing,b-two,c-three,d-four', catalogue).ids,
    ['a-one', 'b-two', 'c-three']);
  assert.deepEqual(parseCompareHash('#compare', catalogue), { view: 'compare', ids: [] });
  assert.deepEqual(parseCompareHash('#compare=A-ONE,B-Two', catalogue).ids, ['a-one', 'b-two'],
    'a shouted comparison link still lands');
  assert.equal(parseCompareHash('#explore', catalogue), null);
  assert.equal(parseCompareHash('#compare=<script>', catalogue), null);
  assert.equal(parseCompareHash('', catalogue), null);
});

test('note overlap counts canonical notes once and marks shared and unique', () => {
  const a = scent('a', { topNotes: ['Bergamot'], middleNotes: [], baseNotes: ['Ambrox'] });
  const b = scent('b', { topNotes: ['Bergamot', 'Lemon'], middleNotes: [], baseNotes: ['Ambroxan'] });
  const c = scent('c', { topNotes: ['Bergamot'], middleNotes: ['Rose'], baseNotes: [] });
  const overlap = noteOverlap([a, b, c]);
  assert.equal(overlap.distinct, 4);
  assert.deepEqual(overlap.shared.map(row => [row.note, row.count, row.inAll]),
    [['Bergamot', 3, true], ['Ambrox', 2, false]]);
  assert.deepEqual(overlap.unique, [[], ['Lemon'], ['Rose']]);
  assert.deepEqual(overlap.pairs.map(pair => [pair.a, pair.b, pair.shared, pair.overlap]),
    [['a', 'b', 2, 67], ['a', 'c', 1, 33], ['b', 'c', 1, 25]]);
  assert.deepEqual(noteOverlap([]), { shared: [], unique: [], pairs: [], distinct: 0 });
});

test('the summary only states what the profiles support', () => {
  const a = scent('Alpha', { occasions: ['Work', 'Casual'], seasons: ['Spring', 'Summer'] });
  const b = scent('Beta', { occasions: ['Work'], seasons: ['Spring'], baseNotes: ['Musk'] });
  const summary = compareSummary([a, b]);
  assert.match(summary, /share 2 of 4 distinct notes \(Bergamot, Lavender\)/);
  assert.match(summary, /All suit Work\./);
  assert.match(summary, /Shared seasons: Spring\./);
  assert.equal(compareSummary([a]), '');
  const apart = compareSummary([
    scent('x', { topNotes: ['Fig'], middleNotes: [], baseNotes: [], occasions: [], seasons: [] }),
    scent('y', { topNotes: ['Oud'], middleNotes: [], baseNotes: [], occasions: [], seasons: [] }),
  ]);
  assert.match(apart, /No notes in common across 2 distinct notes/);
});

test('a three-way summary never credits the third scent with a pair note', () => {
  const bare = { middleNotes: [], baseNotes: [], occasions: [], seasons: [] };
  const a = scent('a', { ...bare, topNotes: ['Bergamot', 'Rose'] });
  const b = scent('b', { ...bare, topNotes: ['Bergamot'] });
  const c = scent('c', { ...bare, topNotes: ['Rose'] });
  const summary = compareSummary([a, b, c]);
  assert.match(summary, /2 of 2 distinct notes appear in at least two of them/);
  assert.doesNotMatch(summary, /They share|All three share/);
  const all = compareSummary([a, b, scent('d', { ...bare, topNotes: ['Bergamot'] })]);
  assert.match(all, /All three share 1 of 2 distinct notes/);
});

test('leaders need a strict lead and a real rating; ties name nobody', () => {
  const strong = scent('Strong One', { longevity: 'Very Strong', sillage: 'Strong' });
  const mild = scent('Mild One', { longevity: 'Light', sillage: 'Strong' });
  const leaders = Object.fromEntries(compareLeaders([strong, mild]).map(row => [row.label, row]));
  assert.equal(leaders['Longest-lasting'].name, 'Strong One');
  assert.equal(leaders['Biggest trail'].id, null);
  assert.match(leaders['Biggest trail'].detail, /Level at Strong sillage: Strong One and Mild One/);
  const unrated = compareLeaders([
    scent('a', { longevity: 'Not rated' }), scent('b', { longevity: 'Light' }),
  ]);
  assert.ok(!unrated.some(row => row.label === 'Longest-lasting'),
    'one rated scent cannot lead an unrated one');
  assert.deepEqual(compareLeaders([strong]), []);
});

test('only-differences rows compare plain values', () => {
  assert.equal(rowDiffers(['Spring · Summer', 'spring · summer']), false);
  assert.equal(rowDiffers(['Strong', 'Light']), true);
  assert.equal(rowDiffers(['Strong']), false);
});

test('the picker ranks name matches over notes and excludes the selection', () => {
  const catalogue = [
    scent('cedar-wood', { name: 'Cedar Wood', brand: 'Acme', topNotes: ['Lemon'] }),
    scent('plain', { name: 'Plain', brand: 'Acme', topNotes: ['Cedar'] }),
    scent('cedar-selected', { name: 'Cedar Selected', brand: 'Acme' }),
  ];
  assert.deepEqual(comparePickerResults(catalogue, 'cedar', ['cedar-selected']).map(f => f.id),
    ['cedar-wood', 'plain']);
  assert.deepEqual(comparePickerResults(catalogue, 'c', []), []);
  assert.deepEqual(comparePickerResults(catalogue, 'zzz', []), []);
});

test('the shipped comparison is wired for picker, sharing and differences', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  assert.match(app, /import\('\.\/compare\.mjs'\)/);
  assert.match(app, /id="compare-picker"/);
  assert.match(app, /data-compare-diff/);
  assert.match(app, /data-share-compare/);
  assert.match(app, /parseCompareHash\(location\.hash,catalogue\)/);
  assert.match(sw, /'compare\.mjs'/, 'the service worker precaches compare.mjs');
});

test('picker search ignores word order, like the main search', () => {
  const catalogue = [scent('dior-sauvage', { name: 'Sauvage', brand: 'Dior' })];
  assert.equal(comparePickerResults(catalogue, 'sauvage dior', []).length, 1);
  assert.equal(comparePickerResults(catalogue, 'dior sauvage', []).length, 1);
  assert.equal(comparePickerResults(catalogue, 'sauvage chanel', []).length, 0);
});

test('summary lists three or more shared occasions readably', () => {
  const occasions = ['Work', 'Casual', 'Evening', 'Formal'];
  const summary = compareSummary([scent('a', { occasions }), scent('b', { occasions })]);
  assert.match(summary, /All suit Work, Casual, Evening and Formal\./);
});

test('a leader crowned on estimated ratings says so', () => {
  const leaders = compareLeaders([
    scent('Estimated One', { longevity: 'Very Strong', estimated: ['longevity'] }),
    scent('Mild One', { longevity: 'Light' }),
  ]);
  assert.match(leaders.find(row => row.label === 'Longest-lasting').detail, /\(estimated\)$/);
});

test('picker matches word prefixes, not substrings, and aliases resolve', () => {
  const catalogue = [
    { id: 'cloud', name: 'Cloud', brand: 'Ariana Grande', topNotes: ['Lavender'], middleNotes: [], baseNotes: [] },
    { id: 'oud-wood', name: 'Oud Wood', brand: 'Tom Ford', topNotes: [], middleNotes: [], baseNotes: ['Oud'] },
    { id: 'mfk-baccarat-rouge-540', name: 'Baccarat Rouge 540', brand: 'MFK',
      aliases: ['mfk-bacarat-rouge-540'], topNotes: [], middleNotes: [], baseNotes: [] },
  ];
  assert.deepEqual(comparePickerResults(catalogue, 'oud').map(f => f.id), ['oud-wood']);
  assert.deepEqual(parseCompareHash('#compare=mfk-bacarat-rouge-540,oud-wood', catalogue).ids,
    ['mfk-baccarat-rouge-540', 'oud-wood']);
  assert.deepEqual(comparePickerResults(catalogue, 'oud', [], -1), []);
  const empty = noteOverlap([
    { id: 'a', topNotes: [''], middleNotes: [], baseNotes: [] },
    { id: 'b', topNotes: ['!!!'], middleNotes: [], baseNotes: [] },
  ]);
  assert.deepEqual(empty.shared, []);
  assert.equal(empty.distinct, 0);
});

test('shared seasons and wearing range ignore case and repeats', () => {
  const a = scent('a', { seasons: ['Summer', 'summer', 'Summer'], weather: ['Warm', 'Warm'] });
  const b = scent('b', { seasons: ['SUMMER'], weather: ['Warm'] });
  assert.match(compareSummary([a, b]), /Shared seasons: Summer\./);
  const breadth = compareLeaders([a, b]).find(row => row.label === 'Widest wearing range');
  assert.equal(breadth.id, null);
});

test('a tied closest pair is named as a tie, not a winner', () => {
  const rows = ['c', 'd', 'e'].map(id => scent(id, {
    topNotes: ['Bergamot'], middleNotes: [], baseNotes: [],
  }));
  const summary = compareSummary(rows);
  assert.match(summary, /Closest pairs: c and d, c and e, d and e at 100% note overlap\./);
});

test('a current id wins over an alias, and a scent never compares with itself', () => {
  const catalogue = [scent('x'), scent('y', { aliases: ['x'] })];
  assert.deepEqual(parseCompareHash('#compare=x', catalogue).ids, ['x']);
  assert.equal(compareSummary([scent('a'), scent('a')]), '');
  assert.deepEqual(compareLeaders([scent('a'), scent('a')]), []);
  assert.deepEqual(noteOverlap([scent('a'), scent('a')]).pairs, []);
  assert.deepEqual(comparePickerResults([null, scent('alpha')], 'alpha', []).map(f => f.id), ['alpha']);
});

test('a level leader says what the pair is level at', () => {
  const a = scent('a', { longevity: 'Strong' });
  const b = scent('b', { longevity: 'Strong' });
  const row = compareLeaders([a, b]).find(r => r.label === 'Longest-lasting');
  assert.equal(row.id, null);
  assert.match(row.detail, /Strong longevity/);
});

test('a level leader resting on an estimate says so', () => {
  const measured = scent('Measured', { longevity: 'Strong' });
  const guessed = scent('Guessed', { longevity: 'Strong', estimated: ['longevity'] });
  for (const pair of [[measured, guessed], [guessed, measured]]) {
    const row = compareLeaders(pair).find(r => r.label === 'Longest-lasting');
    assert.match(row.detail, /Level at Strong longevity \(one estimated\):/);
  }
  const both = compareLeaders([guessed, scent('Also Guessed',
    { longevity: 'Strong', estimated: ['longevity'] })])
    .find(r => r.label === 'Longest-lasting');
  assert.match(both.detail, /\(estimated\):/);
  assert.doesNotMatch(both.detail, /one estimated/);
});

test('the picker speaks Explore shorthand and ranks the scent named first', () => {
  // "pdm layton", "jpg le male", "tf tobacco", "br540" and
  // "dolce and gabbana light" all found nothing in the picker while
  // Explore found them, and "sauvage dior" offered Eau Sauvage
  // before Sauvage.
  const catalogue = [
    scent('layton', { name: 'Layton', brand: 'Parfums de Marly' }),
    scent('le-male', { name: 'Le Male', brand: 'Jean Paul Gaultier' }),
    scent('le-male-elixir', { name: 'Le Male Elixir', brand: 'Jean Paul Gaultier' }),
    scent('tobacco-vanille', { name: 'Tobacco Vanille', brand: 'Tom Ford' }),
    scent('br540', { name: 'Baccarat Rouge 540', brand: 'Maison Francis Kurkdjian' }),
    scent('light-blue', { name: 'Light Blue', brand: 'Dolce & Gabbana' }),
    scent('eau-sauvage', { name: 'Eau Sauvage', brand: 'Dior' }),
    scent('sauvage', { name: 'Sauvage', brand: 'Dior' }),
  ];
  const first = q => comparePickerResults(catalogue, q, [])[0]?.id;
  assert.equal(first('pdm layton'), 'layton');
  assert.equal(first('jpg le male'), 'le-male');
  assert.equal(first('tf tobacco'), 'tobacco-vanille');
  assert.equal(first('br540'), 'br540');
  assert.equal(first('dolce and gabbana light'), 'light-blue');
  assert.equal(first('d&g light blue'), 'light-blue');
  assert.equal(first('sauvage dior'), 'sauvage');
});

test('a level wearing range is level at the total, not the first split', () => {
  // Same breadth, different make-up: the detail once printed the
  // first scent's occasions/seasons/weather as if both shared it.
  const a = scent('Alpha', { occasions: ['Work', 'Casual', 'Formal'],
    seasons: ['Winter'], weather: ['Cold'] });
  const b = scent('Beta', { occasions: ['Work'],
    seasons: ['Winter', 'Summer'], weather: ['Cold', 'Cool'] });
  const row = compareLeaders([a, b]).find(r => r.label === 'Widest wearing range');
  assert.equal(row.id, null);
  assert.match(row.detail, /Level at 5 wearing tags/);
  assert.doesNotMatch(row.detail, /3 occasions/);
  // A clear winner still names its own split, singulars included.
  const c = scent('Gamma', { occasions: ['Work'], seasons: ['Winter'], weather: ['Cold'] });
  const win = compareLeaders([a, c]).find(r => r.label === 'Widest wearing range');
  assert.match(win.detail, /3 occasions · 1 season · 1 weather setting/);
});
