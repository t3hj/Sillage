import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The design layer is presentation only. These tests pin the promises it
// makes — load order, offline availability, touch targets, a tab bar
// that fits every destination, and motion that stills on request — so a
// later tidy-up cannot quietly undo them.

const css = readFileSync(new URL('../dist/design.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');

test('the design layer loads last and is precached for offline use', () => {
  const order = ['style.css', 'midnight.css', 'design.css']
    .map(name => html.indexOf(`href="${name}"`));
  assert.ok(order.every(index => index >= 0), 'all three sheets are linked');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'design.css loads after midnight.css');
  assert.match(sw, /'design\.css'/, 'the service worker precaches design.css');
});

test('the design layer brings in nothing external', () => {
  assert.doesNotMatch(css, /@import|https?:|url\(/);
  assert.doesNotMatch(css, /font-family:[^;]*(?:google|cdn)/i);
});

test('primary controls keep 44px touch targets', () => {
  for (const selector of ['.button.small', '.chip', '.nav', '.category', '.save-button']) {
    const rule = css.match(new RegExp(`\\${selector}(?![\\w-])[^{]*\\{([^}]*)\\}`));
    assert.ok(rule, `${selector} is styled by the design layer`);
    assert.match(rule[1], /(?:min-height|height|width):\s*(?:4[4-9]|[5-9]\d)px/,
      `${selector} keeps a 44px target`);
  }
});

test('the mobile tab bar fits all six destinations on one row', () => {
  const destinations = [...html.matchAll(/data-view="(\w+)"/g)].map(([, view]) => view);
  assert.equal(new Set(destinations).size, 6);
  assert.match(css, /grid-template-columns:\s*repeat\(6, minmax\(0, 1fr\)\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/, 'the tab bar clears the home indicator');
});

test('motion is opt-in and stills completely for reduced-motion users', () => {
  const optIn = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  const firstKeyframe = css.indexOf('@keyframes sillage-');
  assert.ok(optIn >= 0 && firstKeyframe > optIn, 'keyframes live behind no-preference');
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /animation:\s*none !important/);
  assert.match(reduced, /transition:\s*none !important/);
});

test('keyframes animate transform and opacity only, never layout', () => {
  const keyframes = [...css.matchAll(/@keyframes [^{]+\{([\s\S]*?)\n  \}/g)]
    .map(([, body]) => body).join('\n');
  assert.ok(keyframes.length > 0);
  assert.doesNotMatch(keyframes, /(?:^|[;{]\s*)(?:width|height|top|left|right|bottom|margin|padding)\s*:/m);
});

test('floating layers clear the mobile tab bar', () => {
  assert.match(css, /\.compare-tray \{\s*\n\s*bottom: calc\(76px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /\.toast \{ bottom: calc\(88px \+ env\(safe-area-inset-bottom\)\)/);
});

test('form text is 16px on mobile so iOS does not zoom on focus', () => {
  const mobile = css.slice(css.indexOf('@media (max-width: 600px)'));
  assert.match(mobile, /input, select, textarea,[\s\S]*?font-size: 16px/);
});
