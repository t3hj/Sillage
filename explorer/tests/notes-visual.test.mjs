import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../dist/${name}`, import.meta.url), 'utf8');
const app = read('app.js');
const css = read('notes.css');

test('note journey is CSS/SVG/text only, with honest empty stages', () => {
  assert.match(app, /function noteJourney\(f\)/);
  assert.match(app, /note-band empty/);
  assert.match(app, /nothing is inferred to fill the gap/);
  assert.match(app, /Incomplete pyramid/);
  assert.match(app, /Position not given by the source/);
  assert.match(app, /class="note-chip" data-accord=/);
  assert.match(css, /\.note-band\[data-stage="base"\]/);
  assert.match(css, /forced-colors/);
  // No ingredient imagery is introduced anywhere in the visual system.
  assert.doesNotMatch(css, /url\(/);
  assert.doesNotMatch(app, /ingredient[^<]{0,40}<img/i);
});

test('estimated guidance and photo coverage are labelled where used', () => {
  assert.match(app, /estTag\(f,'weather'\)/);
  assert.match(app, /estTag\(f,'longevity'\)/);
  assert.match(app, /guidance estimated/);
  assert.match(app, /Licence not recorded for this legacy photo/);
  assert.match(app, /designed monogram tile, never a stand-in bottle/);
  assert.match(app, /journeyDots\(f\)/);
  assert.match(app, /tier-bar/);
});

test('notes.css ships linked and precached', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('design.css') < html.indexOf('notes.css'));
  assert.match(read('sw.js'), /'notes\.css'/);
});
