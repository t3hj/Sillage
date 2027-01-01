import test from 'node:test';
import assert from 'node:assert/strict';
import {matchPastedList, parsePastedList, pastedListReport, personalEntryParts, recordsFromSelection} from '../dist/bulk-import.mjs';
import {validRecord} from '../dist/collection.mjs';

// Synthetic catalogue only — no real shelf, no scraped list.
const catalogue = [
  {id: 'example-cedar-edt', name: 'Cedar', brand: 'Example', concentration: 'Eau de Toilette'},
  {id: 'example-cedar-parfum', name: 'Cedar', brand: 'Example', concentration: 'Parfum'},
  {id: 'example-eau-cedar', name: 'Eau Cedar', brand: 'Example', concentration: 'Eau de Toilette'},
  {id: 'sample-amber-wood', name: 'Amber Wood', brand: 'Sample House', concentration: 'Eau de Parfum'},
  {id: 'sample-amber-wood-her', name: 'Amber Wood for Her', brand: 'Sample House', concentration: 'Eau de Parfum'},
  {id: 'fixture-vetiver-noir', name: 'Vétiver Noir', brand: 'Fixture', concentration: 'Eau de Parfum'},
];

test('parsing strips bullets, numbering, years and blank lines', () => {
  assert.deepEqual(
    parsePastedList('- Example Cedar\n2. Sample House Amber Wood (2019)\n\n• Fixture Vetiver Noir;\n'),
    ['Example Cedar', 'Sample House Amber Wood', 'Fixture Vetiver Noir']);
  assert.deepEqual(parsePastedList(''), []);
  assert.deepEqual(parsePastedList(null), []);
});

test('exact and reordered names match strongly and start ticked', () => {
  const [exact, reordered, accented] = matchPastedList(
    'Sample House Amber Wood\nAmber Wood by Sample House\nFixture Vetiver Noir', catalogue);
  // "Amber Wood" alone is ambiguous with the "for Her" edition only if
  // scores tie; here the plain edition wins outright.
  assert.equal(exact.status, 'strong');
  assert.equal(exact.profileId, 'sample-amber-wood');
  assert.equal(exact.selectedByDefault, true);
  assert.equal(reordered.status, 'duplicate'); // same bottle as line one
  assert.equal(accented.profileId, 'fixture-vetiver-noir');
  assert.equal(accented.selectedByDefault, true);
});

test('concentration variants are a question, not a pre-ticked guess', () => {
  const [ambiguous] = matchPastedList('Example Cedar', catalogue);
  assert.equal(ambiguous.status, 'check');
  assert.equal(ambiguous.selectedByDefault, false);
  assert.ok(ambiguous.alternatives.length >= 2);
  const [edt] = matchPastedList('Example Cedar EDT', catalogue);
  assert.equal(edt.profileId, 'example-cedar-edt');
  assert.equal(edt.status, 'strong');
  const [eau] = matchPastedList('Example Eau Cedar', catalogue);
  assert.equal(eau.profileId, 'example-eau-cedar');
});

test('typos still match, invented names are honestly unmatched', () => {
  const [typo, invented, brandOnly] = matchPastedList(
    'Sample House Amber Wod\nNonexistent Moonlight Zebra\nExample', catalogue);
  assert.equal(typo.profileId, 'sample-amber-wood');
  assert.equal(invented.status, 'unmatched');
  assert.equal(invented.profileId, null);
  assert.equal(invented.selectedByDefault, false);
  assert.equal(brandOnly.status, 'unmatched');
});

test('bottles already owned are flagged duplicate and not ticked', () => {
  const owned = [{id: 'owned-1', catalogueId: 'sample-amber-wood', name: 'Amber Wood', brand: 'Sample House', concentration: 'Eau de Parfum', productType: 'fragrance', variantStatus: 'confirmed'}];
  const [row] = matchPastedList('Sample House Amber Wood', catalogue, owned);
  assert.equal(row.status, 'duplicate');
  assert.equal(row.selectedByDefault, false);
});

test('records are built only from confirmed selections', () => {
  const rows = matchPastedList('Sample House Amber Wood\nExample Cedar\nNonexistent Moonlight Zebra', catalogue);
  const {records, skipped} = recordsFromSelection([
    {row: rows[0], choice: rows[0].profileId},
    {row: rows[1], choice: 'skip'},
    {row: rows[2], choice: 'personal'},
  ], catalogue, []);
  assert.equal(records.length, 2);
  assert.ok(records.every(validRecord));
  assert.equal(records[0].catalogueId, 'sample-amber-wood');
  assert.equal(records[0].variantStatus, 'confirmed');
  assert.equal(records[1].catalogueId, null);
  assert.equal(records[1].variantStatus, 'unconfirmed');
  assert.deepEqual(skipped, ['Example Cedar']);
});

test('selection cannot add the same bottle twice', () => {
  const rows = matchPastedList('Sample House Amber Wood\nAmber Wood by Sample House', catalogue);
  const {records, skipped} = recordsFromSelection(
    rows.map(row => ({row, choice: 'sample-amber-wood'})), catalogue, []);
  assert.equal(records.length, 1);
  assert.equal(skipped.length, 1);
});

test('personal entry parts split common shelf formats', () => {
  assert.deepEqual(personalEntryParts('Moonlight Zebra by Nobody'), {name: 'Moonlight Zebra', brand: 'Nobody'});
  assert.deepEqual(personalEntryParts('Nobody - Moonlight Zebra'), {brand: 'Nobody', name: 'Moonlight Zebra'});
  assert.deepEqual(personalEntryParts('Moonlight Zebra'), {brand: 'Not recorded', name: 'Moonlight Zebra'});
});

test('a house name containing Parfum is not a concentration', () => {
  const rows = matchPastedList('Parfum de Marly Layton', [
    { id: 'pdm-layton', name: 'Layton', brand: 'Parfums de Marly', concentration: 'Eau de Parfum' },
  ]);
  assert.equal(rows[0].profileId, 'pdm-layton');
  assert.equal(rows[0].status, 'strong');
});

test('joined and split spellings match: 9pm, Santal33, L Homme', () => {
  // "Afnan 9pm" was unmatched and "Prada L Homme" ranked the wrong
  // flanker first at weak confidence, because token matching knew
  // neither digit-joined names nor single-letter joins.
  const shelf = [
    {id: 'afnan-9pm-edp', name: '9 PM', brand: 'Afnan', concentration: 'Eau de Parfum'},
    {id: 'lelabo-santal-33', name: 'Santal 33', brand: 'Le Labo', concentration: 'Eau de Parfum'},
    {id: 'prada-lhomme', name: "L'Homme", brand: 'Prada', concentration: 'Eau de Toilette'},
    {id: 'prada-lhomme-prada', name: "L'Homme Prada", brand: 'Prada', concentration: 'Eau de Parfum'},
  ];
  const rows = matchPastedList(
    ['Afnan 9pm', 'Le Labo Santal33', 'Prada L Homme'].join('\n'), shelf, []);
  assert.equal(rows[0].status, 'strong');
  assert.equal(rows[0].profileId, 'afnan-9pm-edp');
  assert.equal(rows[1].profileId, 'lelabo-santal-33');
  assert.equal(rows[2].alternatives[0].profileId, 'prada-lhomme');
  assert.notEqual(rows[2].status, 'weak');
});

test('records from selection survive junk selections', () => {
  assert.deepEqual(recordsFromSelection(null, null, null), { records: [], skipped: [] });
  assert.deepEqual(recordsFromSelection([null, {}, { row: null, choice: 'personal' }], catalogue),
    { records: [], skipped: [] });
});

test('the paste caps report what they dropped', () => {
  const many = Array.from({ length: 305 }, (_, i) => 'Scent ' + i).join('\n');
  assert.deepEqual(pastedListReport(many), { kept: 300, overLimit: 5, tooLong: 0 });
  assert.deepEqual(pastedListReport('x'.repeat(161)), { kept: 0, overLimit: 0, tooLong: 1 });
  assert.deepEqual(pastedListReport('Dior Sauvage\n\nBleu de Chanel'),
    { kept: 2, overLimit: 0, tooLong: 0 });
  assert.deepEqual(pastedListReport(null), { kept: 0, overLimit: 0, tooLong: 0 });
});

test('a bottle owned under an old id reads as a duplicate', () => {
  const profile = { id: 'a', aliases: ['old-a'], name: 'Alpha', brand: 'Brand', concentration: 'Eau de Parfum' };
  const rows = matchPastedList('Brand Alpha', [profile], [{ id: 'r1', catalogueId: 'old-a' }]);
  assert.equal(rows[0].status, 'duplicate');
  assert.equal(rows[0].selectedByDefault, false);
});

test('a spelled-out concentration is not part of the name', () => {
  // "Example Cedar Eau de Toilette" once matched Eau Cedar strongly:
  // coreTokens dropped "toilette" but kept "eau de", so the
  // concentration phrase read as name words. The phrase is a
  // concentration wherever it sits; "eau" alone still separates
  // Eau Cedar from Cedar.
  const [row] = matchPastedList('Example Cedar Eau de Toilette', catalogue);
  assert.equal(row.profileId, 'example-cedar-edt');
  const [eau] = matchPastedList('Example Eau Cedar', catalogue);
  assert.equal(eau.profileId, 'example-eau-cedar');
});

test('a concentration carried only in the name still counts', () => {
  // Homme Cologne and Aventus Cologne carry no concentration field;
  // the name is the only statement. Ignoring it tied them at 100
  // with the eau de toilette edition a paste actually named.
  const rows = [
    { id: 'a-edt', name: 'Alpha', brand: 'Example', concentration: 'Eau de Toilette' },
    { id: 'a-cologne', name: 'Alpha Cologne' , brand: 'Example' },
  ];
  const [edt] = matchPastedList('Example Alpha Eau de Toilette', rows);
  assert.equal(edt.profileId, 'a-edt');
  assert.equal(edt.status, 'strong');
  const [cologne] = matchPastedList('Example Alpha Cologne', rows);
  assert.equal(cologne.profileId, 'a-cologne');
});

test('house abbreviations people paste actually match', () => {
  // Search finds "YSL Libre" through the profile id; paste import
  // left it unmatched, and "PDM Layton" matched nothing anywhere.
  const rows = [
    { id: 'ysl-libre', name: 'Libre', brand: 'Yves Saint Laurent', concentration: 'Eau de Parfum' },
    { id: 'pdm-layton', name: 'Layton', brand: 'Parfums de Marly', concentration: 'Eau de Parfum' },
    { id: 'mfk-540', name: 'Baccarat Rouge 540', brand: 'Maison Francis Kurkdjian', concentration: 'Eau de Parfum' },
  ];
  assert.equal(matchPastedList('YSL Libre', rows)[0].profileId, 'ysl-libre');
  assert.equal(matchPastedList('PDM Layton', rows)[0].profileId, 'pdm-layton');
  assert.equal(matchPastedList('MFK Baccarat Rouge 540', rows)[0].profileId, 'mfk-540');
});

test('more house abbreviations people paste actually match', () => {
  const rows = [
    { id: 'jpg-le-male', name: 'Le Male', brand: 'Jean Paul Gaultier', concentration: 'Eau de Toilette' },
    { id: 'tf-noir', name: 'Noir Extreme', brand: 'Tom Ford', concentration: 'Eau de Parfum' },
    { id: 'cdg-wonderwood', name: 'Wonderwood', brand: 'Comme des Garçons', concentration: 'Eau de Parfum' },
  ];
  assert.equal(matchPastedList('JPG Le Male', rows)[0].profileId, 'jpg-le-male');
  assert.equal(matchPastedList('TF Noir Extreme', rows)[0].profileId, 'tf-noir');
  assert.equal(matchPastedList('CDG Wonderwood', rows)[0].profileId, 'cdg-wonderwood');
});
