import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildExplorerScento, samePerfume } from '../../scripts/explorer-scento.mjs';
import { findProfile } from '../dist/engine.mjs';

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const core = load('../dist/catalogue.json');
const extra = load('../dist/catalogue-extra.json');
const scento = load('../dist/catalogue-scento.json');
const imported = load('../../catalogue/imported/scento.json');
const merged = [...core, ...extra, ...scento];

const row = (overrides) => ({
  id: 'test-row',
  name: 'Test Scent',
  brand: 'Test House',
  concentration: 'Eau de Parfum',
  topNotes: ['Bergamot'],
  middleNotes: ['Lavender'],
  baseNotes: ['Cedar'],
  seasons: ['Spring'],
  weather: ['Mild'],
  occasions: ['Casual'],
  timeOfDay: ['Day'],
  vibes: ['Fresh'],
  longevity: 'Moderate',
  sillage: 'Moderate',
  intensity: 'Moderate',
  source: 'Scento',
  ...overrides,
});

test('dedup: same id as a curated entry is skipped', () => {
  const { entries, skipped } = buildExplorerScento({
    scento: [row({ id: 'armaf-club-de-nuit-intense-man' })],
    core,
    extra,
  });
  assert.equal(entries.length, 0);
  assert.equal(skipped[0].reason, 'extra-id');
});

test('dedup: same brand + name + concentration under a different id is skipped', () => {
  const { entries, skipped } = buildExplorerScento({
    scento: [row({ id: 'french-avenue-liquid-brun', brand: 'French Avenue', name: 'Liquid Brun' })],
    core,
    extra,
  });
  assert.equal(entries.length, 0);
  assert.equal(skipped[0].reason, 'extra-match');
  assert.equal(skipped[0].duplicateOf, 'french-avenue-liquid-brun-edp');
});

test('dedup: EDT and EDP of one scent stay distinct', () => {
  const edt = row({ id: 'scent-edt', concentration: 'Eau de Toilette' });
  const edp = row({ id: 'scent-edp', concentration: 'Eau de Parfum' });
  assert.equal(samePerfume(edt, edp), false);
  const { entries } = buildExplorerScento({
    scento: [edt, edp],
    core: [],
    extra: [],
  });
  assert.equal(entries.length, 2);
});

test('dedup: brand substring matching catches house-name variants', () => {
  assert.equal(
    samePerfume(
      row({ brand: 'Maison Margiela Fragrances', name: 'Jazz Club' }),
      row({ brand: 'Maison Margiela', name: 'Jazz Club' }),
    ),
    true,
  );
});

test('dedup: an unstated concentration still matches a stated one', () => {
  assert.equal(
    samePerfume(
      row({ concentration: '' }),
      row({ concentration: 'Eau de Parfum' }),
    ),
    true,
  );
});

test('dedup: internal duplicates keep the first row only', () => {
  const { entries, skipped } = buildExplorerScento({
    scento: [
      row({ id: 'afnan-supremacy-collectors-edition', name: 'Supremacy Collectors Edition', brand: 'Afnan', concentration: '' }),
      row({ id: 'afnan-supremacy-collectors-edition-2', name: 'Supremacy Collectors Edition', brand: 'Afnan', concentration: '' }),
    ],
    core: [],
    extra: [],
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].id, 'afnan-supremacy-collectors-edition');
  assert.equal(skipped[0].reason, 'internal-duplicate');
});

test('generated file: 1,425 Scento entries, sorted by id, unique ids', () => {
  assert.equal(scento.length, 1425);
  assert.deepEqual(
    scento.map((f) => f.id),
    [...scento.map((f) => f.id)].sort(),
  );
  assert.equal(new Set(scento.map((f) => f.id)).size, 1425);
});

test('merged catalogue: 1,515 entries with no id overlap between the three files', () => {
  assert.equal(core.length, 38);
  assert.equal(extra.length, 52);
  assert.equal(merged.length, 1515);
  assert.equal(new Set(merged.map((f) => f.id)).size, 1515);
});

test('merged catalogue: no two entries are the same perfume (brand + name + concentration)', () => {
  const byName = new Map();
  for (const f of merged) {
    const key = `${f.brand.toLowerCase()}|${f.name.toLowerCase()}`;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(f);
  }
  const dupes = [];
  for (const [, group] of byName) {
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++)
        if (samePerfume(group[i], group[j])) dupes.push([group[i].id, group[j].id]);
  }
  assert.deepEqual(dupes, []);
});

test('generated entries carry notes, wearing guidance and honest estimated flags', () => {
  for (const f of scento) {
    assert(f.topNotes.length + f.middleNotes.length + f.baseNotes.length > 0, `${f.id}: notes`);
    assert(f.seasons.length > 0, `${f.id}: seasons`);
    assert(f.weather.length > 0, `${f.id}: weather`);
    assert(f.occasions.length > 0, `${f.id}: occasions`);
    assert(f.timeOfDay.length > 0, `${f.id}: timeOfDay`);
    assert.equal(f.source, 'Scento');
    assert.match(f.sourceUrl, /^https:\/\/www\.scento\.com\//);
    for (const field of ['occasions', 'weather', 'longevity', 'sillage', 'intensity'])
      assert(f.estimated.includes(field), `${f.id}: estimated lacks ${field}`);
  }
});

test('generated file matches a fresh rebuild from the imported snapshot', () => {
  const { entries, skipped } = buildExplorerScento({ scento: imported, core, extra });
  assert.deepEqual(
    entries.map((f) => f.id),
    scento.map((f) => f.id),
  );
  assert.equal(skipped.length, imported.length - scento.length);
});

test('every pre-existing catalogue id still resolves in the merged catalogue', () => {
  for (const id of [
    'valentino-uomo-born-in-roma-ivory-edt',
    'mfk-baccarat-rouge-540',
    'bleu-de-chanel-edp',
    'armaf-club-de-nuit-intense',
    'armaf-club-de-nuit-intense-man',
    'hermes-terre-dhermes-parfum',
    'dior-sauvage-elixir',
    'armani-acqua-di-gio-parfum',
    'lattafa-khamrah',
    'french-avenue-liquid-brun-edp',
  ]) {
    assert(findProfile(merged, id), `${id} resolves`);
  }
  // The old misspelled id still resolves through its alias.
  assert.equal(findProfile(merged, 'mfk-bacarat-rouge-540')?.id, 'mfk-baccarat-rouge-540');
});

test('Gucci Guilty Black cites a Guilty Black listing, not Guilty Essence', () => {
  const f = findProfile(merged, 'gucci-guilty-black-pour-homme-edt');
  assert.equal(f.source, 'Perfume Click');
  assert.match(f.sourceUrl, /Gucci-Guilty-Black-Pour-Homme/);
  assert.ok(!f.sourceUrl.includes('essence'), 'sourceUrl must not point at a different fragrance');
});

test('Guerlain Herbes Troublantes is sourced from Guerlain, not an aggregator', () => {
  const f = findProfile(merged, 'guerlain-herbes-troublantes');
  assert.equal(f.source, 'Guerlain');
  assert.match(f.sourceUrl, /^https:\/\/www\.guerlain\.com\//);
  // Its year was only provenanced by the off-limits source it used to
  // cite; it stays absent until licensed enrichment carries it.
  assert.equal(f.year, undefined);
});

test('no merged entry is sourced from an off-limits database', () => {
  for (const f of merged) {
    assert.ok(!/fragrantica|parfumo/i.test(f.source ?? ''), `${f.id}: source ${f.source}`);
    assert.ok(!/fragrantica|parfumo/i.test(f.sourceUrl ?? ''), `${f.id}: sourceUrl ${f.sourceUrl}`);
  }
});

test('Davidoff Caribbean Summer keeps its aggregator credit: no brand page exists for the 2018 edition', () => {
  const f = findProfile(merged, 'davidoff-cool-water-caribbean-summer-edt');
  assert.equal(f.source, 'Perfumica');
});
