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
  const order = ['style.css', 'theme.css', 'design.css']
    .map(name => html.indexOf(`href="${name}"`));
  assert.ok(order.every(index => index >= 0), 'all three sheets are linked');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'design.css loads after theme.css');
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
  const keyframes = [...css.matchAll(/@keyframes [^{]+\{([\s\S]*?)\n {2}\}/g)]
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

test('community-lite sections share the design layer and keep 44px targets', () => {
  for (const selector of ['.scent-of-day', '.poll-option', '.poll-standings li', '.verdict-share']) {
    assert.ok(css.includes(selector), `${selector} is styled by the design layer`);
  }
  const poll = css.match(/\.poll-option \{([^}]*)\}/);
  assert.match(poll[1], /min-height:\s*44px/, 'poll options keep a 44px target');
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /renderScentOfDay\(\)/, 'Explore renders the scent of the day');
  assert.match(app, /renderThisOrThat\(\)/, 'Journal renders this-or-that');
  assert.match(sw, /'community\.mjs'/, 'the service worker precaches community.mjs');
});

test('focus ring, off-screen rendering skip and print layout stay pinned', () => {
  assert.match(css, /:focus-visible \{\s*\n\s*outline: 2px solid var\(--gold\)/);
  assert.match(css, /content-visibility:\s*auto/);
  assert.match(css, /contain-intrinsic-height: auto 420px/);
  assert.doesNotMatch(css, /contain-intrinsic-size: auto 420px/, 'no intrinsic width to overflow phones');
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /content-visibility:\s*visible/, 'print renders every card');
  assert.match(print, /\.header nav/, 'print drops the chrome');
  // Hard-coded cream chips/tags/monogram sat outside the variable
  // swap and printed at about 1.2-1.6:1 on white.
  assert.match(print, /\.chip,\.tags span,\.family-tag,\.rank-tag,\.review-tag,/);
  assert.match(print, /\.bottle-mono\{background:#fff;color:#14201a;/);
  assert.match(print, /\.insights-bar-fill\{background:#7a5c14;/);
});

test('text-height controls from the older sheets keep 44px targets', () => {
  for (const selector of ['footer button, footer a', '.toast button', '.comparison .remove']) {
    const rule = css.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`));
    assert.ok(rule, `${selector} is styled by the design layer`);
    assert.match(rule[1], /min-height:\s*44px/, `${selector} keeps a 44px target`);
  }
});

test('grids and long names cannot overflow a narrow viewport', () => {
  assert.match(css, /body \{ overflow-x: clip; \}/);
  assert.match(css, /minmax\(min\(280px, 100%\), 1fr\)/, 'insights grid fits 320px');
  assert.match(css, /\.poll-pair \{ grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\); \}/);
  assert.match(css, /\.family-tag, \.rank-tag \{[^}]*text-overflow: ellipsis/);
});

test('daily-pick reasons and profile facts are set to read', () => {
  assert.match(css, /\.match-reasons li \{ font-size: 13px;/);
  assert.match(css, /\.detail-meta \{/);
  assert.match(css, /\.performance \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /detail-meta/, 'the profile renders family and vibes');
  assert.match(app, /wardrobe\.mjs/, 'the app loads wardrobe intelligence');
  assert.match(sw, /'wardrobe\.mjs'/, 'the service worker precaches wardrobe.mjs');
});

test('keyboard focus is never suppressed or hidden under the chrome', () => {
  assert.match(css, /\.search-wrap input:focus-visible \{[\s\S]*?outline: 2px solid var\(--gold\)/,
    'the search field gets the same focus ring as every other control');
  assert.match(css, /html \{ scroll-padding-top: 92px; \}/,
    'focused content clears the sticky header');
  assert.match(css, /@media \(max-width: 600px\) \{\s*html \{ scroll-padding-bottom: calc\(84px \+ env\(safe-area-inset-bottom\)\)/,
    'focused content clears the mobile tab bar');
  assert.match(css, /\.skip \{[\s\S]*?min-height: 44px/, 'the skip link is a full target');
  assert.match(css, /\.card-name \{[\s\S]*?min-height: 44px/,
    'a card name is a button, so it keeps a 44px target');
});

test('landscape phones clear the notch and keep their height for content', () => {
  assert.match(css, /padding-inline: max\(5%, env\(safe-area-inset-left\), env\(safe-area-inset-right\)\)/);
  const landscape = css.slice(css.indexOf('@media (max-height: 500px) and (orientation: landscape)'));
  assert.match(landscape, /\.header \{ height: 56px; \}/);
  assert.match(landscape, /dialog \{ max-height: calc\(100dvh - 16px\); \}/);
});

test('insight cards settle in, and still completely on request', () => {
  const optIn = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
  assert.match(optIn, /\.insights-grid > \*, \.scent-of-day[\s\S]*?animation: sillage-card/);
  const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.insights-grid > \*[\s\S]*?animation: none !important/);
  assert.match(css, /transition: none !important/, 'transitions still under reduced motion');
});


test('shelf balance renders in the journal with its honest labels', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /renderShelfBalance\(records\)/, 'the journal renders shelf balance');
  assert.match(app, /SHELF BALANCE · FROM YOUR SHELF/);
  assert.match(app, /does not mean they smell the same/,
    'close neighbours are labelled as shared notes, not sameness');
  assert.match(app, /demo wardrobe is not counted/);
  assert.ok(css.includes('.shelf-balance .balance-family'), 'the section shares the design layer');
});

test('scripted scrolling stills for reduced-motion users', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /scrollIntoView\(\{behavior:'smooth'/,
    'an explicit smooth behaviour would override the reduced-motion sheet');
  assert.match(app, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\?'auto':'smooth'/);
});

test('every top-level page loads style.css before theme.css', () => {
  // 69 selectors are defined in both sheets, so the order decides which
  // wins. The app loads style then theme; privacy, data-notice and
  // for-brands loaded them the other way round, so their buttons and
  // eyebrows rendered from the losing layer.
  for (const page of ['index.html', 'privacy.html', 'data-notice.html', 'for-brands.html', 'submit-brand.html', '404.html']) {
    const source = readFileSync(new URL(`../dist/${page}`, import.meta.url), 'utf8');
    const style = source.indexOf('style.css');
    const theme = source.indexOf('theme.css');
    assert.ok(style >= 0 && theme > style, `${page} loads theme.css before style.css`);
  }
});

test('catalogue counts print with thousands separators like the guides', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /catalogue\.length\.toLocaleString\('en-GB'\)\+' scents, ready to explore'/);
  assert.match(app, /values\.length\.toLocaleString\('en-GB'\)/);
});


test('an empty collection shows no search or filter controls over nothing', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /displayRecords\(\)\.length\?`<div class="collection-controls">/);
  assert.match(app, /\$\('#collection-search'\)\?\.addEventListener/);
});

test('zero counts wear no badge in the nav or the saved tab', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  // A green "0" beside Compare and "Saved 0" tell a first visitor
  // nothing they do not know; the badges appear with the first entry.
  assert.match(html, /id="nav-count" hidden>0</);
  assert.equal((app.match(/\$\('#nav-count'\)\.hidden=!state\.compare\.length;/g) || []).length, 2);
  assert.match(app, /id="saved-count"\$\{state\.saved\.length\?'':' hidden'\}/);
  assert.match(app, /\$\('#saved-count'\)\.hidden=!state\.saved\.length;/);
  assert.match(css, /#nav-count\[hidden\][^{]*\{[^}]*display:\s*none/);
});

test('mobile search and sort controls do not clip their own text', () => {
  // The base sheet caps the sort select at 130px; at the mobile 16px
  // input size "The Sillage edit" clipped mid-word beside its chevron.
  assert.match(css, /\.sort-wrap select \{ max-width: min\(240px, 70vw\); text-overflow: ellipsis; \}/);
  assert.match(css, /\.search-row \.search-wrap \{ flex: 1 1 0; min-width: 0; \}/);
  assert.match(css, /\.search-wrap input \{ height: 52px; padding-right: 14px; \}/);
  // The category row scrolls sideways on a phone; a right-edge fade
  // says so instead of cutting "Amber & gourmand" dead.
  assert.match(css, /\.category-row \{ -webkit-mask-image: linear-gradient\(to right, #000 calc\(100% - 28px\), transparent\); mask-image: linear-gradient\(to right, #000 calc\(100% - 28px\), transparent\); \}/);
});

test('forced colours keep selected states in the user palette', () => {
  // forced-color-adjust:none kept gold/forest selections inside a
  // High Contrast palette chosen to replace them, while the weather
  // toggle and calendar day lost their selection entirely once
  // their colours were forced away.
  assert.doesNotMatch(css, /forced-color-adjust:\s*none/);
  const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
  assert.match(forced, /\.nav\.active,\.chip\.selected,\.scope-button\.active,\.weather-mode button\.active,\.save-button\.saved\{background:Highlight;color:HighlightText;/);
  assert.match(forced, /\.cal-day\.selected\{outline:2px solid Highlight;/);
});

test('one-count lines read as one, not as a plural', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  // A first bottle produced "1 fragrance entries", "1 variants
  // need a closer look" and "1 bottles · 1 wears" in the sync
  // conflict panel; backup summaries said "1 verdicts".
  assert.match(app, /fragrance entr\$\{fragranceCount===1\?'y':'ies'\}/);
  assert.match(app, /variant\$\{reviewCount===1\?' needs':'s need'\} a closer look/);
  assert.match(app, /demo bottle\$\{demo\.length===1\?'':'s'\} generated/);
  assert.doesNotMatch(app, /\$\{(?:summary\.records|summary\.fragrances|summary\.verdicts|local\.records\.length|local\.journal\.entries\.length)\} (?:collection entries|fragrances|verdicts|bottles|wears)/);
});
