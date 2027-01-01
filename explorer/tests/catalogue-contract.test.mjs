import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { samePerfume } from '../../scripts/explorer-scento.mjs';

// Catalogue coverage / contract gate.
//
// The weekly catalogue refresh and any hand curation land through a pull
// request; this gate is what stops a refresh silently shrinking the
// catalogue, dropping bottle photos, widening a known data gap or breaking
// attribution. Everything below is computed from the shipped files — there
// are no per-fragrance lists to maintain by hand.
//
// BASELINE is the state of main on 13 December 2026, plus the Fragrance
// Hunter import that landed the same day, its headline-note follow-up
// and the listing-format follow-up (583 entries: two-note house listings
// such as Chanel Chance import, house-prefixed duplicates of Scento
// entries were removed, and spray-card/refill/purse/size listing titles
// clean instead of rejecting the row; its note lists are mostly not
// tied to a concentration and some are untiered, which is why the
// concentration/top/base gaps moved — reviewed, not silent). Photo
// coverage is ratcheted to the 118 verified bottles of the same day.
// Counts and photo
// coverage may only grow; known gaps may only shrink. When a deliberate
// catalogue change moves a number the "wrong" way (for example a refresh
// that adds entries without concentrations), update BASELINE in the same
// pull request so the change is reviewed rather than silent.
const BASELINE = {
  total: 2097,
  core: 38,
  extra: 52,
  scento: 1425,
  fragranceHunter: 583,
  photos: 118,
  // Known gaps at baseline: entries missing each optional field.
  missing: {
    concentration: 800,
    subfamily: 470,
    seasons: 13,
    timeOfDay: 14,
    vibes: 28,
    topNotes: 207,
    baseNotes: 200,
    sourceUrl: 38,
    // 1,981 at the 13 Dec baseline; Wikidata year enrichment (14 Dec)
    // filled six. One further year was removed on 28 Dec because its
    // only provenance was an off-limits source, so the gap is 1,976
    // until a licensed source carries that year.
    year: 1976,
  },
};

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const core = load('../dist/catalogue.json');
const extra = load('../dist/catalogue-extra.json');
const scento = load('../dist/catalogue-scento.json');
const fragranceHunter = load('../dist/catalogue-fragrance-hunter.json');
const catalogue = [...core, ...extra, ...scento, ...fragranceHunter];
const photos = load('../dist/photos.json');
const photoEntries = Object.entries(photos).filter(([, photo]) => photo?.path);

const REQUIRED_STRINGS = ['id', 'name', 'brand', 'family', 'description', 'source'];
const NOTE_FIELDS = ['topNotes', 'middleNotes', 'baseNotes'];
const LIST_FIELDS = [...NOTE_FIELDS, 'seasons', 'weather', 'occasions', 'timeOfDay', 'vibes'];
const ENUMS = {
  seasons: ['Spring', 'Summer', 'Autumn', 'Winter'],
  weather: ['Cold', 'Cool', 'Mild', 'Warm', 'Hot', 'Rainy', 'Humid', 'Dry'],
  occasions: ['Work', 'University', 'Casual', 'Date', 'Date Night', 'Night Out', 'Formal', 'Gym', 'Outdoor', 'Home', 'Evening'],
  timeOfDay: ['Morning', 'Day', 'Evening', 'Night'],
  vibes: ['Fresh', 'Clean', 'Spicy', 'Professional', 'Elegant', 'Playful', 'Citrus', 'Dark', 'Woody', 'Sweet', 'Relaxed', 'Sexy'],
  longevity: ['Light', 'Moderate', 'Strong', 'Very Strong', 'Not rated'],
  sillage: ['Light', 'Moderate', 'Strong', 'Very Strong', 'Not rated'],
  intensity: ['Light', 'Moderate', 'Strong', 'Very Strong', 'Not rated'],
};
// Every key an entry may carry. A new field is a deliberate schema change:
// add it here (and validate it below) in the same pull request.
const KNOWN_KEYS = new Set([
  ...REQUIRED_STRINGS,
  ...LIST_FIELDS,
  'concentration', 'subfamily', 'sourceUrl', 'estimated', 'popularity',
  'year', 'yearSourceUrl', 'perfumer', 'perfumerSourceUrl', 'profileOrigin', 'performance', 'gender',
  'notesAreFlat', 'aliases', 'identitySourceUrl',
  'longevity', 'sillage', 'intensity',
]);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isHttpsUrl = (value) => {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};

test('gate: catalogue and photo coverage do not regress below baseline', () => {
  assert.ok(core.length >= BASELINE.core, `core ${core.length} < ${BASELINE.core}`);
  assert.ok(extra.length >= BASELINE.extra, `extra ${extra.length} < ${BASELINE.extra}`);
  assert.ok(scento.length >= BASELINE.scento, `scento ${scento.length} < ${BASELINE.scento}`);
  assert.ok(
    fragranceHunter.length >= BASELINE.fragranceHunter,
    `fragranceHunter ${fragranceHunter.length} < ${BASELINE.fragranceHunter}`,
  );
  assert.ok(catalogue.length >= BASELINE.total, `total ${catalogue.length} < ${BASELINE.total}`);
  assert.ok(
    photoEntries.length >= BASELINE.photos,
    `verified bottle photos ${photoEntries.length} < ${BASELINE.photos}`,
  );
});

test('gate: known data gaps do not widen', () => {
  const missing = {
    concentration: catalogue.filter((f) => !f.concentration?.trim()).length,
    subfamily: catalogue.filter((f) => !f.subfamily?.trim()).length,
    seasons: catalogue.filter((f) => f.seasons.length === 0).length,
    timeOfDay: catalogue.filter((f) => f.timeOfDay.length === 0).length,
    vibes: catalogue.filter((f) => f.vibes.length === 0).length,
    topNotes: catalogue.filter((f) => f.topNotes.length === 0).length,
    baseNotes: catalogue.filter((f) => f.baseNotes.length === 0).length,
    sourceUrl: catalogue.filter((f) => !f.sourceUrl).length,
    year: catalogue.filter((f) => !f.year).length,
  };
  for (const [field, count] of Object.entries(missing)) {
    assert.ok(
      count <= BASELINE.missing[field],
      `${field} missing on ${count} entries, baseline allows ${BASELINE.missing[field]}`,
    );
  }
});

test('gate: every entry matches the catalogue schema', () => {
  const problems = [];
  for (const f of catalogue) {
    const at = f?.id ?? '(no id)';
    for (const key of Object.keys(f)) {
      if (!KNOWN_KEYS.has(key)) problems.push(`${at}: unknown key ${key}`);
    }
    for (const field of REQUIRED_STRINGS) {
      if (typeof f[field] !== 'string' || !f[field].trim()) problems.push(`${at}: ${field} must be a non-empty string`);
    }
    if (typeof f.id === 'string' && !SLUG.test(f.id)) problems.push(`${at}: id is not a slug`);
    for (const field of LIST_FIELDS) {
      if (!Array.isArray(f[field]) || f[field].some((v) => typeof v !== 'string' || !v.trim())) {
        problems.push(`${at}: ${field} must be an array of non-empty strings`);
      }
    }
    if (NOTE_FIELDS.every((field) => Array.isArray(f[field]))
      && NOTE_FIELDS.reduce((sum, field) => sum + f[field].length, 0) === 0) {
      problems.push(`${at}: carries no notes at all`);
    }
    for (const field of ['weather', 'occasions']) {
      if (Array.isArray(f[field]) && f[field].length === 0) problems.push(`${at}: ${field} must not be empty`);
    }
    for (const [field, allowed] of Object.entries(ENUMS)) {
      const values = Array.isArray(f[field]) ? f[field] : [f[field]];
      for (const value of values) {
        if (!allowed.includes(value)) problems.push(`${at}: ${field} value ${JSON.stringify(value)} is not in the enum`);
      }
    }
    if (f.concentration !== undefined && (typeof f.concentration !== 'string' || !f.concentration.trim())) {
      problems.push(`${at}: concentration must be a non-empty string when present`);
    }
    if (f.subfamily !== undefined && (typeof f.subfamily !== 'string' || !f.subfamily.trim())) {
      problems.push(`${at}: subfamily must be a non-empty string when present`);
    }
    if (f.sourceUrl !== undefined && !isHttpsUrl(f.sourceUrl)) problems.push(`${at}: sourceUrl must be an https URL`);
    if (f.identitySourceUrl !== undefined && !isHttpsUrl(f.identitySourceUrl)) {
      problems.push(`${at}: identitySourceUrl must be an https URL`);
    }
    if (f.yearSourceUrl !== undefined && !isHttpsUrl(f.yearSourceUrl)) {
      problems.push(`${at}: yearSourceUrl must be an https URL`);
    }
    if (f.yearSourceUrl !== undefined && f.year === undefined) {
      problems.push(`${at}: yearSourceUrl without a year`);
    }
    if (f.perfumerSourceUrl !== undefined && !isHttpsUrl(f.perfumerSourceUrl)) {
      problems.push(`${at}: perfumerSourceUrl must be an https URL`);
    }
    if (f.perfumerSourceUrl !== undefined && !f.perfumer) {
      problems.push(`${at}: perfumerSourceUrl without a perfumer`);
    }
    if (f.year !== undefined && (!Number.isInteger(f.year) || f.year < 1800 || f.year > 2100)) {
      problems.push(`${at}: year must be a plausible integer`);
    }
    if (f.popularity !== undefined && !(typeof f.popularity === 'number' && f.popularity >= 0)) {
      problems.push(`${at}: popularity must be a non-negative number`);
    }
    if (f.estimated !== undefined
      && (!Array.isArray(f.estimated) || f.estimated.some((v) => typeof v !== 'string' || !v.trim()))) {
      problems.push(`${at}: estimated must be an array of field names`);
    }
    if (f.aliases !== undefined
      && (!Array.isArray(f.aliases) || f.aliases.some((v) => typeof v !== 'string' || !SLUG.test(v)))) {
      problems.push(`${at}: aliases must be slugs`);
    }
  }
  assert.deepEqual(problems.slice(0, 25), [], `${problems.length} schema problem(s)`);
});

test('gate: no duplicate ids, aliases or perfumes', () => {
  const ids = catalogue.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate catalogue ids');
  const aliases = catalogue.flatMap((f) => f.aliases ?? []);
  assert.equal(new Set(aliases).size, aliases.length, 'duplicate aliases');
  for (const alias of aliases) assert.ok(!ids.includes(alias), `alias ${alias} collides with a catalogue id`);

  const byBrandName = new Map();
  for (const f of catalogue) {
    const key = `${f.brand.toLowerCase()}|${f.name.toLowerCase()}`;
    if (!byBrandName.has(key)) byBrandName.set(key, []);
    byBrandName.get(key).push(f);
  }
  const dupes = [];
  for (const group of byBrandName.values()) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (samePerfume(group[i], group[j])) dupes.push([group[i].id, group[j].id]);
      }
    }
  }
  assert.deepEqual(dupes, [], 'same perfume listed twice');
});

test('gate: the explorer core stays in sync with the hand-written source', () => {
  assert.deepEqual(core, load('../../catalogue/data/core.json'));
});

test('gate: Scento attribution is present wherever Scento data ships', () => {
  // Generated entries link back to Scento itself. A few curated entries
  // credit Scento for the notes but link the brand's own product page;
  // those must still carry an https source and their estimated flags.
  for (const f of scento) {
    assert.equal(f.source, 'Scento', `${f.id}: generated entries credit Scento`);
    assert.match(f.sourceUrl ?? '', /^https:\/\/www\.scento\.com\//, `${f.id}: Scento sourceUrl`);
  }
  for (const f of catalogue.filter((entry) => entry.source === 'Scento')) {
    assert.ok(isHttpsUrl(f.sourceUrl), `${f.id}: Scento-sourced entries keep a source link`);
    assert.ok(Array.isArray(f.estimated) && f.estimated.length > 0, `${f.id}: estimated flags`);
  }
  const notice = read('../../catalogue/NOTICE.md');
  for (const fragment of ['Scento Perfume Database', 'CC BY 4.0', 'https://www.scento.com/perfume-database']) {
    assert.ok(notice.includes(fragment), `catalogue/NOTICE.md must keep: ${fragment}`);
  }
  const snapshot = load('../../catalogue/imported/_scento-snapshot.json');
  assert.equal(snapshot.license, 'CC BY 4.0');
  assert.match(snapshot.url, /^https:\/\/www\.scento\.com\//);
  const dataNotice = read('../dist/data-notice.html');
  for (const fragment of ['Scento Perfume Database', 'Creative Commons Attribution 4.0']) {
    assert.ok(dataNotice.includes(fragment), `data-notice.html must keep: ${fragment}`);
  }
});

test('gate: Fragrance Hunter attribution is present wherever its data ships', () => {
  for (const f of fragranceHunter) {
    assert.equal(f.source, 'Fragrance Hunter', `${f.id}: generated entries credit Fragrance Hunter`);
    assert.ok(isHttpsUrl(f.sourceUrl), `${f.id}: sourced note-list link`);
    assert.ok(Array.isArray(f.estimated) && f.estimated.length > 0, `${f.id}: estimated flags`);
  }
  const notice = read('../../catalogue/NOTICE.md');
  for (const fragment of ['Fragrance Hunter', 'CC BY 4.0', 'https://fragrancehunter.ai/studies/fragrance-notes-dataset']) {
    assert.ok(notice.includes(fragment), `catalogue/NOTICE.md must keep: ${fragment}`);
  }
  const snapshot = load('../../catalogue/imported/_fragrance-hunter-snapshot.json');
  assert.equal(snapshot.license, 'CC BY 4.0');
  assert.match(snapshot.url, /^https:\/\/fragrancehunter\.ai\//);
  const dataNotice = read('../dist/data-notice.html');
  assert.ok(dataNotice.includes('Fragrance Hunter'), 'data-notice.html must credit Fragrance Hunter');
  assert.ok(notice.includes('Wikidata') && notice.includes('CC0'), 'catalogue/NOTICE.md must credit Wikidata CC0 enrichment');
  assert.ok(dataNotice.includes('Wikidata'), 'data-notice.html must credit Wikidata');
});

test('gate: every bottle photo is verified, credited and points at a real entry', () => {
  const ids = new Set(catalogue.map((f) => f.id));
  const paths = new Set();
  for (const [id, photo] of Object.entries(photos)) {
    assert.ok(ids.has(id), `photo for unknown catalogue id ${id}`);
    if (!photo.path) {
      assert.ok(photo.note?.trim(), `${id}: photo-less entry must say why`);
      continue;
    }
    assert.match(photo.path, new RegExp(`^assets/bottles/${id}\\.(jpg|png|webp)$`), `${id}: photo path`);
    assert.ok(!paths.has(photo.path), `${id}: photo path reused`);
    paths.add(photo.path);
    assert.match(photo.sha256 ?? '', /^[0-9a-f]{64}$/, `${id}: pinned sha256`);
    assert.ok(photo.credit?.trim(), `${id}: photo credit`);
    assert.ok(isHttpsUrl(photo.source), `${id}: photo source must be an https URL`);
    assert.ok(isHttpsUrl(photo.url), `${id}: photo url must be an https URL`);
    assert.ok(Number.isInteger(photo.width) && photo.width > 0, `${id}: photo width`);
    assert.ok(Number.isInteger(photo.height) && photo.height > 0, `${id}: photo height`);
  }
});

test('gate: the public collection and wishlist seeds stay empty', () => {
  assert.deepEqual(load('../dist/collection.json').records, []);
  assert.deepEqual(load('../dist/wishlist.json').items, []);
});

import { buildUnifiedCatalogue } from '../../scripts/build-unified-catalogue.mjs';

test('unified catalogue is the one delivery path: every entry once, in source order', () => {
  const unified = load('../dist/catalogue-all.json');
  const expected = buildUnifiedCatalogue([
    ['core', core], ['extra', extra], ['scento', scento], ['fragrance-hunter', fragranceHunter],
  ]);
  assert.equal(unified.count, unified.fragrances.length);
  assert.equal(unified.count, expected.count);
  assert.equal(unified.version, expected.version);
  assert.deepEqual(unified.fragrances.map(f => f.id), expected.fragrances.map(f => f.id));
  assert.equal(new Set(unified.fragrances.map(f => f.id)).size, unified.count);
  assert.ok(unified.count >= BASELINE.total, `unified ${unified.count} < ${BASELINE.total}`);
});

test('unified builder keeps the first source on a duplicate id and rejects id-less rows', () => {
  const built = buildUnifiedCatalogue([['core', [{ id: 'a', name: 'Core' }]], ['extra', [{ id: 'a', name: 'Extra' }, { id: 'b' }]]]);
  assert.deepEqual(built.fragrances.map(f => f.name ?? f.id), ['Core', 'b']);
  assert.deepEqual(built.skipped, [{ id: 'a', source: 'extra' }]);
  assert.throws(() => buildUnifiedCatalogue([['core', [{ name: 'No id' }]]]), /without an id/);
});

test('note lists are normalised: no same-tier duplicates, one casing, flat lists flagged', () => {
  const built = buildUnifiedCatalogue([['core', [
    { id: 'a', topNotes: ['Mandarin', 'Mandarin', 'Bergamot'], middleNotes: ['Lavender'], baseNotes: ['Musk', 'Lavender'] },
    { id: 'b', topNotes: [], middleNotes: ['Woody Notes', 'Spice'], baseNotes: [] },
    { id: 'c', topNotes: ['Woody notes'], middleNotes: ['Rose'], baseNotes: ['Woody notes'] },
    { id: 'd', topNotes: ['Woody notes'], middleNotes: ['Iris'], baseNotes: ['Cedarwood'], notesAreFlat: false },
  ]]]);
  const [a, b, c, d] = built.fragrances;
  // Same-tier duplicate dropped; a note repeated across tiers stays.
  assert.deepEqual(a.topNotes, ['Mandarin', 'Bergamot']);
  assert.deepEqual(a.baseNotes, ['Musk', 'Lavender']);
  // Majority casing wins catalogue-wide.
  assert.deepEqual(b.middleNotes, ['Woody notes', 'Spice']);
  assert.deepEqual(c.topNotes, ['Woody notes']);
  // A single filled tier is a flat list, presented without invented order.
  assert.equal(b.notesAreFlat, true);
  assert.ok(!('notesAreFlat' in a));
  assert.ok(!('notesAreFlat' in d));
  // The shipped catalogue carries the same guarantees.
  const unified = load('../dist/catalogue-all.json');
  for (const entry of unified.fragrances) {
    for (const tier of ['topNotes', 'middleNotes', 'baseNotes']) {
      const notes = (entry[tier] || []).map(note => note.toLowerCase());
      assert.equal(new Set(notes).size, notes.length, `${entry.id} ${tier} repeats a note`);
    }
    const filled = ['topNotes', 'middleNotes', 'baseNotes'].filter(tier => entry[tier]?.length).length;
    if (filled === 1) assert.equal(entry.notesAreFlat, true, `${entry.id} single-tier list not flagged flat`);
  }
  const casings = new Map();
  for (const entry of unified.fragrances) {
    for (const tier of ['topNotes', 'middleNotes', 'baseNotes']) {
      for (const note of entry[tier] || []) {
        const key = note.toLowerCase();
        if (casings.has(key)) assert.equal(casings.get(key), note, `note casing split: ${note}`);
        else casings.set(key, note);
      }
    }
  }
});

test('display names carry no listing punctuation and subfamilies one casing', () => {
  const built = buildUnifiedCatalogue([['core', [
    { id: 'a', name: 'Amber Musk :', subfamily: 'Fresh woody', topNotes: ['Bergamot'] },
    { id: 'b', name: 'Devotion Intense, .', subfamily: 'Fresh Woody', topNotes: ['Bergamot'] },
    { id: 'c', name: 'Si Eau de Toilette - .', subfamily: 'Fresh Woody', topNotes: ['Bergamot'] },
    { id: 'd', name: 'R.E.M.', topNotes: ['Bergamot'] },
    { id: 'e', name: 'Seductive Homme,', topNotes: ['Bergamot'] },
    { id: 'f', name: 'LA ROSA POUR FEMME', topNotes: ['Bergamot'] },
    { id: 'g', name: '9 PM', topNotes: ['Bergamot'] },
    { id: 'h', name: 'MYSLF', topNotes: ['Bergamot'] },
    { id: 'i', name: 'Note Di Colonia Iii', topNotes: ['Bergamot'] },
    { id: 'j', name: 'Alexandria Ii', topNotes: ['Bergamot'] },
  ]]]);
  assert.deepEqual(built.fragrances.map(entry => entry.name),
    ['Amber Musk', 'Devotion Intense', 'Si Eau de Toilette', 'R.E.M.',
      'Seductive Homme', 'La Rosa Pour Femme', '9 PM', 'MYSLF',
      'Note Di Colonia III', 'Alexandria II']);
  assert.deepEqual(built.fragrances.slice(0, 3).map(entry => entry.subfamily),
    ['Fresh Woody', 'Fresh Woody', 'Fresh Woody']);
  const unified = load('../dist/catalogue-all.json');
  for (const entry of unified.fragrances) {
    assert.doesNotMatch(entry.name, /\s+:\s*$|,\s*\.\s*$|\s+-\s*\.\s*$|[,;]$/, `${entry.id} name dirt: ${entry.name}`);
    assert.ok(!(entry.name.split(' ').length >= 3 && entry.name === entry.name.toUpperCase()),
      `${entry.id} shouted name: ${entry.name}`);
    assert.doesNotMatch(entry.name, /\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)$/,
      `${entry.id} title-cased roman numeral: ${entry.name}`);
  }
  const casings = new Map();
  for (const entry of unified.fragrances) {
    if (!entry.subfamily) continue;
    const key = entry.subfamily.toLowerCase();
    if (casings.has(key)) assert.equal(casings.get(key), entry.subfamily, `subfamily casing split: ${entry.subfamily}`);
    else casings.set(key, entry.subfamily);
  }
});

test('one house carries one spelling, accents and spacing included', () => {
  const built = buildUnifiedCatalogue([['core', [
    { id: 'a', brand: 'Hermes', name: 'One', topNotes: ['Bergamot'] },
    { id: 'b', brand: 'Hermès', name: 'Two', topNotes: ['Bergamot'] },
    { id: 'c', brand: 'Dolce&Gabbana', name: 'Three', topNotes: ['Bergamot'] },
    { id: 'd', brand: 'Dolce & Gabbana', name: 'Four', topNotes: ['Bergamot'] },
    { id: 'e', brand: 'Dolce & Gabbana', name: 'Five', topNotes: ['Bergamot'] },
  ]]]);
  // A tie keeps the accented form; otherwise the commonest spelling.
  assert.deepEqual(built.fragrances.map(entry => entry.brand),
    ['Hermès', 'Hermès', 'Dolce & Gabbana', 'Dolce & Gabbana', 'Dolce & Gabbana']);
  // The shipped catalogue carries the same guarantee: no two brand
  // spellings that differ only by accent, spacing or punctuation.
  const unified = load('../dist/catalogue-all.json');
  const spellings = new Map();
  for (const entry of unified.fragrances) {
    const key = entry.brand.toLowerCase().normalize('NFD')
      .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (spellings.has(key)) {
      assert.equal(spellings.get(key), entry.brand, `brand spelling split: ${entry.brand}`);
    } else spellings.set(key, entry.brand);
  }
});

test('no placeholder stands in for a subfamily', () => {
  // Burberry Hero Parfum shipped with subfamily "Not supplied": the
  // card and edition line printed it as scent character, the family
  // facet offered it as a value, and search matched the words. A
  // missing subfamily is absent (470 profiles carry none), never a
  // placeholder string.
  const unified = load('../dist/catalogue-all.json');
  for (const entry of unified.fragrances) {
    assert.notEqual(entry.subfamily?.toLowerCase(), 'not supplied', entry.id);
  }
  const built = buildUnifiedCatalogue([['test', [
    { id: 'a', brand: 'Burberry', name: 'Hero Parfum', subfamily: 'Not supplied', topNotes: ['Cypress'] },
    { id: 'b', brand: 'Burberry', name: 'Hero', subfamily: 'Woody', topNotes: ['Bergamot'] },
  ]]]);
  assert.equal(built.fragrances[0].subfamily, undefined);
  assert.equal(built.fragrances[1].subfamily, 'Woody');
});
