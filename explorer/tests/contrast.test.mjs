import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// WCAG 2.2 AA gate for the near-black green, gold and cream theme. Text pairs must reach 4.5:1;
// boundaries of controls and chart bars (non-text) must reach 3:1. The
// pairs below are the ones the CSS actually combines; add a pair here when
// a new colour combination is introduced.

const css = readFileSync(new URL('../dist/theme.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');

const vars = Object.fromEntries(
  [...css.match(/:root \{([^}]*)\}/)[1].matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)]
    .map(([, name, hex]) => [name, hex.toLowerCase()]),
);

function luminance(hex) {
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = channels.map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function ratio(foreground, background) {
  const [hi, lo] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

const resolve = colour => (colour.startsWith('--') ? vars[colour] : colour);

function assertPairs(pairs, minimum, kind) {
  for (const [label, foreground, background] of pairs) {
    const value = ratio(resolve(foreground), resolve(background));
    assert.ok(value >= minimum, `${kind} pair "${label}" is ${value.toFixed(2)}:1, below ${minimum}:1`);
  }
}

test('theme text pairs meet WCAG AA', () => {
  assertPairs([
    ['body text on background', '--ink', '--bg'],
    ['body text on cards', '--ink', '--paper'],
    ['muted text on background', '--muted', '--bg'],
    ['muted text on cards', '--muted', '--paper'],
    ['muted text on pale panels', '--muted', '--pale'],
    ['gold accents on background', '--gold', '--bg'],
    ['gold accents on cards', '--gold', '--paper'],
    ['dark text on gold', '--bg', '--gold'],
    ['white on forest buttons', '#ffffff', '--forest'],
    ['white on forest hover', '#ffffff', '--forest-hover'],
    ['placeholder text on fields', '#a8b39a', '--field'],
    ['scene banner text on forest', '#f3ecd9', '--forest'],
    ['gold eyebrow on forest banner', '#e6c87a', '--forest'],
    ['card brand on cards', '#c2c9ae', '--paper'],
    ['tags', '#e8dfc2', '--bg'],
    ['owned group chips', '#dfe6c8', '#1a2a1e'],
    ['review guidance', '#d7c8a8', '#241f12'],
    ['remove actions on cards', '#ffac9a', '--paper'],
    ['match reasons on cards', '#c9d2b8', '--paper'],
    ['match cautions on cards', '#f5cb8f', '--paper'],
    ['shell chips', '#e8dfc2', '--pale'],
  ], 4.5, 'text');
});

test('control boundaries and chart bars meet non-text contrast', () => {
  assertPairs([
    ['control border on background', '#7d8f6a', '--bg'],
    ['control border on cards', '#7d8f6a', '--paper'],
    ['control border on fields', '#7d8f6a', '--field'],
    ['insight bar on its track', '#8fae6b', '--pale'],
    ['top insight bar on its track', '--gold', '--pale'],
    ['focus outline on background', '--gold', '--bg'],
  ], 3, 'non-text');
  assert.ok(!css.includes('#4c5a48'), 'the old low-contrast control border must not return');
});

test('every monogram ink meets AA on its family tint and the photo stage', () => {
  const themes = [...app.match(/const themes=\{([^}]*)\}/)[1]
    .matchAll(/(\w+|Fougère):\['(#[0-9a-f]{6})','(#[0-9a-f]{6})'\]/gi)];
  assert.ok(themes.length >= 12, 'expected the full family theme table');
  for (const [, family, tint, ink] of themes) {
    assert.ok(ratio(ink, tint) >= 4.5, `${family} monogram ink ${ink} on tint ${tint} is ${ratio(ink, tint).toFixed(2)}:1`);
    assert.ok(ratio(ink, vars['--photo']) >= 4.5, `${family} monogram ink ${ink} on the photo stage is ${ratio(ink, vars['--photo']).toFixed(2)}:1`);
  }
});

test('accord colours meet non-text contrast as bars, and selected motifs stay visible', async () => {
  const guides = readFileSync(new URL('../../scripts/build-guides.mjs', import.meta.url), 'utf8');
  const accordColours = Object.fromEntries(
    [...guides.match(/const accordColours = \{([^}]*)\}/)[1]
      .matchAll(/(\w+):'(#[0-9a-f]{6})'/gi)].map(([, name, hex]) => [name, hex]));
  const notes = readFileSync(new URL('../dist/notes.css', import.meta.url), 'utf8');
  const accords = [...notes.matchAll(/\[data-accord="\w+"\] \{ --accord: (#[0-9a-f]{6}); \}/gi)]
    .map(match => match[1].toLowerCase());
  assert.equal(accords.length, 12, 'expected all twelve accord colours');
  // notes.css mirrors the map the guide heroes read; pin the
  // mirror so app and guides cannot drift into two palettes.
  assert.deepEqual([...accords].sort(), Object.values(accordColours).sort());
  for (const colour of accords) {
    assert.ok(ratio(colour, vars['--pale']) >= 3,
      `accord bar ${colour} on the track is ${ratio(colour, vars['--pale']).toFixed(2)}:1, below 3:1`);
  }
  assert.match(notes, /\.accord-bars \.insights-bar-fill \{ background: var\(--accord/);
  assert.match(notes, /\.chip\.selected \.note-motif \{ color: var\(--bg\); \}/);
  // Note chips are buttons; their border is the control boundary and
  // was 1.8:1 at 22% ink. 45% clears the 3:1 boundary gate.
  assert.match(notes, /\.note-chip \{[^}]*border: 1px solid color-mix\(in srgb, var\(--ink\) 45%/s);
});

test('every focus outline clears non-text contrast on the background', () => {
  // The :where() rule in design.css is the only focus style summary
  // and [tabindex] elements get (zero specificity, so the gold rules
  // for buttons/links/inputs win where they apply). It named the
  // forest green: 2.44:1 on the near-black background, under the
  // 3:1 gate the gold outline passes at 9.79:1.
  const design = readFileSync(new URL('../dist/design.css', import.meta.url), 'utf8');
  for (const [, rule] of design.matchAll(/:focus-visible[^{]*\{([^}]*)\}/g)) {
    assert.doesNotMatch(rule, /--forest/, `focus outline in "${rule.trim()}" is forest on near-black`);
  }
  assert.ok(ratio(vars['--gold'], vars['--bg']) >= 3);
});
