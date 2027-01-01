import test from 'node:test';
import assert from 'node:assert/strict';
import {
  verdictOptions, verdictLabels, validVerdicts, normaliseVerdicts,
  setVerdict, verdictFor, verdictCounts, verdictTotal,
} from '../dist/verdicts.mjs';
import {
  storageKeys, emptyChanges, makeBackup, parseBackup, backupSummary,
  restoreBackup, makeSyncPayload, validSyncPayload,
} from '../dist/storage.mjs';
import { emptyJournal } from '../dist/journal.mjs';

const now = new Date('2026-12-13T18:00:00.000Z');

test('verdict options cover love to want-to-try with labels', () => {
  assert.deepEqual(verdictOptions.map(([id]) => id),
    ['love', 'like', 'meh', 'dislike', 'want-to-try']);
  for (const [id, label] of verdictOptions) assert.equal(verdictLabels[id], label);
});

test('setting, changing and clearing a verdict never mutates the input', () => {
  const start = {};
  const loved = setVerdict(start, 'dior-sauvage-edt', 'love', { note: '  Office safe  ', now });
  assert.deepEqual(start, {});
  assert.deepEqual(loved, {
    'dior-sauvage-edt': { verdict: 'love', note: 'Office safe', updatedAt: now.toISOString() },
  });
  // Changing the verdict keeps the note unless a new one is given.
  const liked = setVerdict(loved, 'dior-sauvage-edt', 'like', { now });
  assert.equal(liked['dior-sauvage-edt'].note, 'Office safe');
  const noted = setVerdict(liked, 'dior-sauvage-edt', 'like', { note: '', now });
  assert.equal(noted['dior-sauvage-edt'].note, '');
  assert.deepEqual(setVerdict(noted, 'dior-sauvage-edt', ''), {});
  assert.throws(() => setVerdict({}, 'x', 'adore'), /Choose a verdict/);
  assert.throws(() => setVerdict({}, '__proto__', 'love'), /could not be saved/);
  assert.throws(() => setVerdict({}, 'x', 'love', { note: 'a'.repeat(501) }), /500/);
});

test('normalise drops damaged entries instead of wiping every verdict', () => {
  // Built through JSON.parse, as stored data arrives, so __proto__ is an
  // own property rather than a prototype assignment.
  const cleaned = normaliseVerdicts(JSON.parse(`{
    "good": {"verdict": "meh"},
    "bad": {"verdict": "adore"},
    "worse": "love",
    "__proto__": {"verdict": "love"},
    "dated": {"verdict": "like", "note": "ok", "updatedAt": "not a date"}
  }`));
  assert.deepEqual(Object.keys(cleaned), ['good']);
  assert.deepEqual(cleaned.good, { verdict: 'meh', note: '' });
  assert.deepEqual(normaliseVerdicts(null), {});
  assert.deepEqual(normaliseVerdicts([]), {});
  assert.equal(validVerdicts(cleaned), true);
  assert.equal(validVerdicts({ x: { verdict: 'adore' } }), false);
  assert.equal(validVerdicts({ x: { verdict: 'love', note: 'a'.repeat(501) } }), false);
});

test('verdict lookup and counts follow option order', () => {
  let verdicts = {};
  verdicts = setVerdict(verdicts, 'a', 'love', { now });
  verdicts = setVerdict(verdicts, 'b', 'love', { now });
  verdicts = setVerdict(verdicts, 'c', 'want-to-try', { now });
  assert.equal(verdictFor(verdicts, 'a').verdict, 'love');
  assert.equal(verdictFor(verdicts, 'missing'), null);
  assert.equal(verdictFor(null, 'a'), null);
  assert.deepEqual(verdictCounts(verdicts),
    { love: 2, like: 0, meh: 0, dislike: 0, 'want-to-try': 1 });
  assert.equal(verdictTotal(verdicts), 3);
});

test('verdicts round-trip through backups and older backups still restore', () => {
  const verdicts = setVerdict({}, 'a', 'dislike', { note: 'Too sweet', now });
  const day = { weatherMode: 'manual', locationMode: 'place', weather: 'Cool', occasion: 'Work', note: '' };
  const backup = makeBackup(emptyChanges(), [], day, now, emptyJournal(), [], verdicts);
  const parsed = parseBackup(JSON.stringify(backup));
  assert.deepEqual(parsed.verdicts, verdicts);
  assert.equal(backupSummary(parsed, [], []).verdicts, 1);

  const store = new Map();
  const storage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  restoreBackup(storage, parsed);
  assert.deepEqual(JSON.parse(store.get(storageKeys.verdicts)), verdicts);

  // A backup from before verdicts existed has no field and still parses.
  const legacy = makeBackup(emptyChanges(), [], day, now, emptyJournal(), []);
  assert.equal('verdicts' in legacy, false);
  assert.equal(parseBackup(JSON.stringify(legacy)).verdicts, undefined);

  // A hand-edited verdict is rejected, checksum or not.
  const tampered = { ...backup, verdicts: { a: { verdict: 'adore' } } };
  assert.throws(() => parseBackup(JSON.stringify(tampered)), /checksum|verdicts/);
});

test('verdicts join the sync payload only when supplied, and validate', () => {
  const verdicts = setVerdict({}, 'a', 'like', { now });
  const withVerdicts = makeSyncPayload([], [], emptyJournal(), [], verdicts);
  assert.deepEqual(withVerdicts.verdicts, verdicts);
  assert.equal(validSyncPayload(withVerdicts), true);
  const without = makeSyncPayload([], [], emptyJournal(), []);
  assert.equal('verdicts' in without, false);
  assert.equal(validSyncPayload(without), true);
  assert.equal(validSyncPayload({ ...withVerdicts, verdicts: { a: { verdict: 'adore' } } }), false);
});

test('a verdict filed under an old id is still the call on this scent', () => {
  assert.equal(verdictFor({ 'old-a': { verdict: 'love' } }, 'a', ['old-a']).verdict, 'love');
  assert.equal(verdictFor({ a: { verdict: 'junk' }, 'old-a': { verdict: 'like' } },
    'a', ['old-a']).verdict, 'like', 'junk under the current id hides nothing');
  assert.equal(verdictFor({ 'old-a': { verdict: 'love' } }, 'a'), null);
});

test('clearing or changing a verdict filed under an old id leaves no ghost', () => {
  const catalogue = [{ id: 'a', aliases: ['old-a'] }];
  const filed = { 'old-a': { verdict: 'love', note: 'First hour' } };
  // Clear must clear: the old entry once resurrected the verdict.
  assert.deepEqual(setVerdict(filed, 'a', '', { aliases: ['old-a'] }), {});
  assert.equal(verdictFor(setVerdict(filed, 'a', '', { aliases: ['old-a'] }), 'a', ['old-a']), null);
  // Change replaces, keeping the note, and counts once.
  const changed = setVerdict(filed, 'a', 'meh', { aliases: ['old-a'], now });
  assert.deepEqual(Object.keys(changed), ['a']);
  assert.equal(changed.a.note, 'First hour');
  assert.equal(verdictTotal(changed, catalogue), 1);
  // A legacy pair already stored counts once, current call winning.
  const legacy = { 'old-a': { verdict: 'love' }, a: { verdict: 'meh' } };
  assert.equal(verdictTotal(legacy, catalogue), 1);
  assert.deepEqual(verdictCounts(legacy, catalogue),
    { love: 0, like: 0, meh: 1, dislike: 0, 'want-to-try': 0 });
  const day = { weatherMode: 'manual', locationMode: 'place', weather: 'Cool', occasion: 'Work', note: '' };
  const backup = makeBackup(emptyChanges(), [], day, now, emptyJournal(), [], legacy);
  assert.equal(backupSummary(backup, [], catalogue).verdicts, 1);
});
