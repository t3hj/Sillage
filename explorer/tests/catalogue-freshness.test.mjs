import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildFreshnessQueue,
  leadQueue,
  nearDuplicatePairs,
  parseBrandFeed,
  provenanceQueue,
  robotsAllows,
  snapshotAlarms,
  validateFeedConfig,
} from '../../scripts/catalogue-freshness.mjs';

// Catalogue freshness: brand feeds are leads only, near-duplicates are
// queued and never auto-merged, provenance gaps are named, and a
// snapshot that shrinks or grows implausibly raises an alarm.

const entry = (overrides = {}) => ({
  id: 'house-sauvage',
  brand: 'House',
  name: 'Sauvage',
  source: 'Scento',
  sourceUrl: 'https://www.scento.com/perfumes/house-sauvage',
  ...overrides,
});

test('freshness: RSS leads keep title, URL and date, never feed copy', () => {
  const leads = parseBrandFeed(
    `<rss><channel>
       <item><title>House New Launch Eau de Parfum 100ml</title>
         <link>https://house.example/perfume/new-launch</link>
         <pubDate>Mon, 21 Dec 2026 09:00:00 GMT</pubDate>
         <description>Copy that must not be reused.</description></item>
       <item><title>House Sauvage</title>
         <link>https://house.example/perfume/sauvage</link></item>
     </channel></rss>`,
    'House',
  );
  assert.equal(leads.length, 2);
  assert.deepEqual(Object.keys(leads[0]).sort(), ['brand', 'publishedAt', 'source', 'title', 'url']);
  assert.ok(!JSON.stringify(leads).includes('must not be reused'));
  const queued = leadQueue(leads, [entry()]);
  assert.equal(queued.length, 1);
  assert.match(queued[0].title, /New Launch/);
  assert.match(queued[0].nextStep, /licensed notes source/);
});

test('freshness: Atom and sitemap feeds parse, non-fragrance URLs do not', () => {
  const atom = parseBrandFeed(
    `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Ambre Neuf</title>
       <link href="https://house.example/ambre-neuf"/>
       <published>2026-12-20T00:00:00Z</published>
       <content>Long copy.</content></entry></feed>`,
    'House',
  );
  assert.equal(atom[0].url, 'https://house.example/ambre-neuf');
  assert.ok(!JSON.stringify(atom).includes('Long copy'));

  const sitemap = parseBrandFeed(
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
       <url><loc>https://house.example/fragrance/ambre-neuf</loc><lastmod>2026-12-20</lastmod></url>
       <url><loc>https://house.example/candles/ambre</loc></url>
     </urlset>`,
    'House',
  );
  assert.equal(sitemap.length, 1);
  assert.equal(sitemap[0].title, 'ambre neuf');
});

test('freshness: robots.txt groups and longest rule win', () => {
  const robots = [
    'User-agent: *',
    'Disallow: /fragrance/',
    'Allow: /fragrance/feed.xml',
    '',
    'User-agent: Sillage',
    'Disallow: /private/',
  ].join('\n');
  assert.equal(robotsAllows(robots, '/fragrance/feed.xml'), true);
  assert.equal(robotsAllows(robots, '/private/feed.xml'), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /', '/anything'), false);
  assert.equal(robotsAllows('', '/anything'), true);
});

test('freshness: near-duplicates queue for review and are never merged', () => {
  const pairs = nearDuplicatePairs(
    [
      entry({ id: 'house-sauvage-elixirr', name: 'Sauvage Elixirr' }),
      entry({ id: 'house-sauvage-edp', name: 'Sauvage', concentration: 'Eau de Parfum' }),
      entry({ id: 'other-sauvage-elixirr', brand: 'Other', name: 'Sauvage Elixirr' }),
    ],
    [entry(), entry({ id: 'house-sauvage-elixir', name: 'Sauvage Elixir' })],
  );
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].candidate.id, 'house-sauvage-elixirr');
  assert.equal(pairs[0].existing.id, 'house-sauvage-elixir');
  assert.match(pairs[0].reason, /never auto-merge/);
});

test('freshness: provenance queue names off-limits sources and unprovenanced facts', () => {
  const queue = provenanceQueue([
    entry({ id: 'a', source: 'Fragrantica', sourceUrl: 'https://www.fragrantica.com/x' }),
    entry({ id: 'b', source: 'Brand listing', sourceUrl: undefined, year: 2020, perfumer: 'Someone' }),
    entry({ id: 'c', year: 2020, perfumer: 'Someone' }),
    entry({
      id: 'd',
      source: 'Guerlain',
      sourceUrl: 'https://www.guerlain.com/x',
      year: 2021,
      yearSourceUrl: 'https://www.wikidata.org/entity/Q1',
      perfumer: 'Someone',
      perfumerSourceUrl: 'https://www.scento.com/perfumes/d',
    }),
  ]);
  assert.deepEqual(
    queue.map((item) => [item.id, item.severity]),
    [['a', 'hard'], ['b', 'review'], ['b', 'review'], ['b', 'review']],
  );
});

test('freshness: snapshot shrinkage and growth raise alarms', () => {
  const diff = { added: Array(30).fill('x'), removed: Array(5).fill('y'), changed: [] };
  const alarms = snapshotAlarms('Example', 100, diff);
  assert.equal(alarms.length, 2);
  assert.match(alarms[0].reason, /shrank 5\.0%/);
  assert.match(alarms[1].reason, /grew 30\.0%/);
  assert.deepEqual(snapshotAlarms('Example', 100, { added: ['a'], removed: ['b'] }), []);
});

test('freshness: feed allowlist is https and one feed per host', () => {
  assert.deepEqual(validateFeedConfig({ feeds: [] }), []);
  assert.throws(
    () => validateFeedConfig({ feeds: [{ brand: 'House', url: 'http://house.example/feed' }] }),
    /must be https/,
  );
  assert.throws(
    () =>
      validateFeedConfig({
        feeds: [
          { brand: 'House', url: 'https://house.example/feed.xml' },
          { brand: 'House', url: 'https://house.example/sitemap.xml' },
        ],
      }),
    /one request per host/,
  );
  const shipped = JSON.parse(
    readFileSync(new URL('../../catalogue/brand-feeds.json', import.meta.url), 'utf8'),
  );
  assert.ok(Array.isArray(validateFeedConfig(shipped)));
});

test('freshness: queue counts every kind of review item', () => {
  const queue = buildFreshnessQueue({
    entries: [entry({ id: 'house-sauvage-elixir', name: 'Sauvage Elixir' }), entry({ id: 'bad', source: 'Parfumo', sourceUrl: 'https://www.parfumo.com/x' })],
    leads: parseBrandFeed(
      '<rss><channel><item><title>Brand New</title><link>https://house.example/new</link></item></channel></rss>',
      'House',
    ),
    candidates: [entry({ id: 'house-sauvage-elixirr', name: 'Sauvage Elixirr' })],
    diffs: [{ label: 'Example', previousCount: 10, diff: { added: ['a', 'b', 'c'], removed: [] } }],
  });
  assert.deepEqual(queue.counts, {
    leads: 1,
    nearDuplicates: 1,
    provenance: 1,
    provenanceHard: 1,
    snapshotAlarms: 1,
  });
});
