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
  assert.match(app, /note-chip.*data-accord=/);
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

test('cards show three notes even for flat or two-stage pyramids', () => {
  // One per listed stage, then fill from the rest of the listed notes.
  assert.match(app, /const staged=\[f\.topNotes\[0\],f\.middleNotes\[0\],f\.baseNotes\[0\]\]/);
  assert.match(app, /cardNotes=\[\.\.\.new Map\(\[\.\.\.staged,\.\.\.notesOf\(f\)\]\.filter\(Boolean\)/);
  // Same-name variants (EDT/EDP pairs) are told apart in the label a
  // screen reader hears, not only in the visible concentration line.
  assert.match(app, /aria-label="Explore \$\{esc\(f\.name\)\}\$\{conc\?/);
  const catalogue = JSON.parse(read('catalogue-index.json')).fragrances;
  const flat = catalogue.filter(f => f.notesAreFlat);
  assert.ok(flat.length > 0);
  // The fill only helps if flat lists actually carry three notes; 17 of
  // 191 list just two, and those cards honestly show two.
  assert.ok(flat.filter(f => new Set(f.middleNotes).size >= 3).length >= flat.length - 20);
});

test('every accord family has a drawn note motif, and bands use the dominant one', async () => {
  const { accordIds, accordMotifs, accordMotifSvg } = await import('../dist/accords.mjs');
  for (const id of [...accordIds, 'none']) {
    assert.match(accordMotifs[id] || '', /^</, `no motif for ${id}`);
    assert.doesNotMatch(accordMotifs[id], /<img|url\(|href/);
  }
  // Motifs are inline SVG symbols, not images, shared with the guide
  // heroes; the footer says the motif groups by family, not appearance.
  assert.match(accordMotifSvg('citrus'), /^<svg class="note-motif" viewBox="0 0 24 24" aria-hidden="true"/);
  assert.equal(accordMotifSvg('bogus'), accordMotifSvg('none'));
  assert.match(app, /not by what the ingredient looks like/);
  assert.doesNotMatch(app, /Dot colour groups/);
  // Chips, explorer chips and the note detail head all carry motifs;
  // each stage band is washed by its dominant accord family.
  assert.match(app, /accordMotifSvg\(accord\)\}\$\{esc\(n\)\}/);
  assert.equal((app.match(/chipMotif\(n\.note\)/g) || []).length, 3);
  assert.match(app, /note-detail-motif/);
  assert.match(app, /const bandAccord=notes=>/);
  assert.match(app, /data-stage="\$\{stage\}" data-accord="\$\{bandAccord\(notes\)\}"/);
  assert.match(css, /\.note-band-art \{[^}]*color: var\(--accord/);
  assert.match(css, /\[data-accord="citrus"\] \{ --accord: #e8c95a; \}/);
});

test('juniper berries and water lily file under their real accords', async () => {
  const { accordForNote } = await import('../dist/accords.mjs');
  assert.equal(accordForNote('Juniper Berries'), 'aromatic');
  assert.equal(accordForNote('Water Lily'), 'floral');
  assert.equal(accordForNote('Blackcurrant Leaf'), 'green');
  assert.equal(accordForNote('Guava'), 'fruity');
  assert.equal(accordForNote('Crème Brûlée'), 'sweet');
});

test('a failed photo index says so instead of claiming no photo exists', () => {
  assert.match(app, /let photos=\{\},photosLoaded=false;/);
  assert.match(app, /Bottle photos could not be loaded just now/);
  // The owner-photo prompt only appears when the index loaded and
  // genuinely carries no photo for the profile.
  assert.match(app, /photosLoaded&&!photos\[f\.id\]\?\.path/);
  // Only same-site paths render, and dimensions only when recorded
  // as positive integers — never width="undefined".
  assert.match(app, /delete photo\.path;/);
  assert.match(app, /Number\.isInteger\(photo\.width\)/);
});

test('the note tier bar counts flat listings instead of renormalising them away', () => {
  assert.match(app, /\['flat','Position not given',summary\.tiers\.flat\]/);
  assert.match(css, /\.tier-bar \.tb-flat/);
  assert.doesNotMatch(app, /const total=summary\.tiers\.top\+summary\.tiers\.middle\+summary\.tiers\.base/);
});

test('chip and accord-bar motifs sit beside their labels, not above them', () => {
  const css = readFileSync(new URL('../dist/notes.css', import.meta.url), 'utf8');
  // style.css sets svg{display:block}; without an inline override the
  // motif stacks over the note name and every chip grows a second line.
  assert.match(css, /\.chip \.note-motif \{[^}]*display: inline-block/);
  assert.match(css, /\.accord-bars \.insights-bar-label \.note-motif \{[^}]*display: inline-block/);
});

test('accord and tier bars survive forced colours and print', () => {
  // The accord fill override outranked the forced-colours Highlight
  // rule, so accord bars vanished in High Contrast while insights
  // bars stayed; tier segments merged into one Highlight block.
  const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)'));
  assert.match(forced, /\.accord-bars \.insights-bar-fill,\.tier-bar i\{background:Highlight\}/);
  assert.match(forced, /\.tier-bar i\{border-inline-end:2px solid Canvas\}/);
  // Bar backgrounds do not print without print-color-adjust: the
  // tier and accord bars printed as empty tracks.
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /print-color-adjust:exact/);
  assert.match(print, /\.accord-bars \.insights-bar-fill,\.journey-dots i\.on\{background:#7a5c14\}/);
});
