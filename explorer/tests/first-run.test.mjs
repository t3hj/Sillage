import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { firstRunState, firstRunSteps, firstRunDismissed } from '../dist/first-run.mjs';

test('a brand-new device sees all three steps, none done', () => {
  const state = firstRunState();
  assert.equal(state.visible, true);
  assert.equal(state.complete, false);
  assert.equal(state.doneCount, 0);
  assert.deepEqual(state.steps.map(s => s.id), ['add-bottle', 'log-wear', 'save-scent']);
  assert.ok(state.steps.every(s => !s.done && s.view && s.label && s.detail));
});

test('progress is computed from real counts, not stored state', () => {
  const state = firstRunState({ collection: 3, journal: 0, wishlist: 0, saved: 1 });
  assert.equal(state.doneCount, 2);
  assert.equal(state.visible, true);
  assert.equal(state.steps.find(s => s.id === 'log-wear').done, false);
});

test('either a wishlist entry or a saved discovery completes the save step', () => {
  assert.equal(firstRunSteps({ wishlist: 1 })[2].done, true);
  assert.equal(firstRunSteps({ saved: 1 })[2].done, true);
  assert.equal(firstRunSteps({})[2].done, false);
});

test('an established wardrobe never sees the checklist', () => {
  const state = firstRunState({ collection: 12, journal: 40, wishlist: 2 });
  assert.equal(state.complete, true);
  assert.equal(state.visible, false);
});

test('dismissal hides it at any stage, and only the exact flag counts', () => {
  assert.equal(firstRunState({}, true).visible, false);
  assert.equal(firstRunDismissed('dismissed'), true);
  for (const stored of [null, undefined, '', 'yes', 'DISMISSED', '{}']) {
    assert.equal(firstRunDismissed(stored), false);
  }
});

test('malformed counts are treated as empty, never as progress', () => {
  const state = firstRunState({ collection: 'many', journal: -2, wishlist: NaN, saved: null });
  assert.equal(state.doneCount, 0);
  assert.equal(state.visible, true);
});

test('junk counts read as an untouched shelf, never a crash', () => {
  assert.equal(firstRunState(null).doneCount, 0);
  assert.equal(firstRunSteps(null).length, 3);
});

test('empty wishlist and journal wear no zeroed summary stats', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  // Same rule the empty collection already follows: counts and period
  // controls render only when there is something to count. A first
  // visit leads with the empty state and its next step instead.
  assert.match(app, /\$\{items\.length\?`<div class="collection-summary">/);
  assert.match(app, /\$\{records\.length\|\|headline\.wears\|\|verdictTotal\(verdicts,catalogue\)\?`<div class="journal-stats">/);
  assert.match(app, /\$\{ins\.totalWears\?periodControl:''\}/);
  assert.match(app, /\$\{journal\.entries\.length\?`<div class="journal-filters">/);
});
