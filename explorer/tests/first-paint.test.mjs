import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../dist/midnight.css',import.meta.url),'utf8');

test('first paint is a meaningful static shell, not a loading line',()=>{
  assert.match(html,/What will you wear today\?/);
  assert.match(html,/daily pick/i);
  assert.match(html,/wear journal/i);
  assert.match(html,/layering/i);
  assert.match(html,/Opening the scent library…/);
  assert.match(html,/<noscript>/);
  // Decorative skeletons must not be announced.
  assert.match(html,/shell-skeletons" aria-hidden="true"/);
});

test('the shell keeps the site unindexed and hard-codes no catalogue counts',()=>{
  assert.match(html,/name="robots" content="noindex,nofollow"/);
  const shell=html.slice(html.indexOf('class="shell"'),html.indexOf('</main>'));
  assert.doesNotMatch(shell,/\d[\d,]*\s+(scents|fragrances|bottles)/i);
});

test('shell motion is opt-in only, so reduced-motion users get a still page',()=>{
  const pulse=css.indexOf('shell-pulse');
  assert.ok(pulse>0);
  assert.ok(css.lastIndexOf('@media (prefers-reduced-motion:no-preference)',pulse)>css.lastIndexOf('.shell{',pulse));
});
