import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Regression guard: the variant-naming pass used `conc` in the scent
// detail and recommendation-card templates without declaring it in
// either scope, so every profile click threw a ReferenceError and no
// detail ever opened — while the whole suite stayed green, because no
// test rendered those templates. Any top-level function in app.js
// that reads `conc` must declare it in its own scope.
const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');

function topLevelFunctions(source) {
  const starts = [...source.matchAll(/^(?:async )?function (\w+)\(/gm)]
    .map(match => ({ name: match[1], at: match.index }));
  return starts.map((start, index) => ({
    name: start.name,
    body: source.slice(start.at, starts[index + 1]?.at ?? source.length),
  }));
}

test('every app.js function that reads conc declares it', () => {
  const offenders = topLevelFunctions(app)
    .filter(({ body }) => /\bconc\b/.test(body))
    .filter(({ body }) => !/const conc=concentrationText\(f\)/.test(body))
    .map(({ name }) => name);
  assert.deepEqual(offenders, [],
    `functions reading an undeclared conc: ${offenders.join(', ')}`);
});

test('the scent detail and recommendation card name the variant', () => {
  const functions = Object.fromEntries(
    topLevelFunctions(app).map(({ name, body }) => [name, body]));
  for (const name of ['openDetail', 'recommendCard']) {
    assert.ok(functions[name], `${name} exists`);
    assert.match(functions[name], /const conc=concentrationText\(f\)/,
      `${name} declares conc before its template reads it`);
    assert.match(functions[name], /aria-label="\$\{isSaved\(f\)\?'Unsave':'Save'\} \$\{esc\(scentLabel\(f\)\)\}"/,
      `${name} save label names the variant`);
  }
});

test('button labels distinguish brand and concentration twins', () => {
  // Three brand-and-name pairs cover two concentrations each and
  // 25 names repeat across brands, but the recommendation card,
  // compare toggle, similar/layering cards, poll and verdict
  // buttons labelled themselves with the name alone, so a screen
  // reader heard the same button twice for different bottles.
  assert.match(app, /const scentLabel=f=>/);
  assert.doesNotMatch(app, /aria-label="(?:Explore|View|Pick) \$\{esc\((?:f|s\.profile|l\.profile)\.name\)\}"/);
  assert.doesNotMatch(app, /aria-label="(?:View|Pick|Add) \$\{esc\((?:f|s\.profile|l\.profile)\.brand\)\} \$\{esc\((?:f|s\.profile|l\.profile)\.name\)\}"/);
  assert.doesNotMatch(app, /aria-label="(?:Remove|Verdict for) \$\{esc\(f\.name\)\}/);
  assert.ok((app.match(/scentLabel\(/g) || []).length >= 12,
    'every scent button label goes through the one label helper');
});
