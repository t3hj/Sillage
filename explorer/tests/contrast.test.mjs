import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// WCAG 2.2 AA gate for the midnight theme. Text pairs must reach 4.5:1;
// boundaries of controls and chart bars (non-text) must reach 3:1. The
// pairs below are the ones the CSS actually combines; add a pair here when
// a new colour combination is introduced.

const css = readFileSync(new URL('../dist/midnight.css', import.meta.url), 'utf8');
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

test('midnight text pairs meet WCAG AA', () => {
  assertPairs([
    ['body text on background', '--ink', '--bg'],
    ['body text on cards', '--ink', '--paper'],
    ['muted text on background', '--muted', '--bg'],
    ['muted text on cards', '--muted', '--paper'],
    ['muted text on pale panels', '--muted', '--pale'],
    ['lime accents on background', '--lime', '--bg'],
    ['lime accents on cards', '--lime', '--paper'],
    ['dark text on lime', '--bg', '--lime'],
    ['white on cobalt buttons', '#ffffff', '--cobalt'],
    ['white on cobalt hover', '#ffffff', '--cobalt-hover'],
    ['placeholder text on fields', '#9ba8c1', '--field'],
    ['scene banner text on cobalt', '#e0e8ff', '--cobalt'],
    ['lime eyebrow on cobalt', '--lime', '--cobalt'],
    ['card brand on cards', '#acbbd9', '--paper'],
    ['tags', '#cfdeff', '#18294e'],
    ['owned group chips', '#c5d6ff', '#172955'],
    ['review guidance', '#d7c8a8', '#241f12'],
    ['remove actions on cards', '#ffac9a', '--paper'],
    ['match reasons on cards', '#bbc9df', '--paper'],
    ['match cautions on cards', '#f5cb8f', '--paper'],
    ['shell chips', '#cfdeff', '--pale'],
  ], 4.5, 'text');
});

test('control boundaries and chart bars meet non-text contrast', () => {
  assertPairs([
    ['control border on background', '#5973aa', '--bg'],
    ['control border on cards', '#5973aa', '--paper'],
    ['control border on fields', '#5973aa', '--field'],
    ['insight bar on its track', '#4775ff', '--pale'],
    ['top insight bar on its track', '--lime', '--pale'],
    ['focus outline on background', '--lime', '--bg'],
  ], 3, 'non-text');
  assert.ok(!css.includes('#425574'), 'the old low-contrast control border must not return');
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
