import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validPriceObservation,
  normalisePriceHistory,
  appendPriceObservation,
  pricePerMl,
  priceHistorySummary,
  priceHistoryLine,
  evaluatePriceAlert,
  targetSizeMl,
  wishlistPriceAlerts,
  applyFeedObservations,
  PRICE_HISTORY_CAP,
} from '../dist/price.mjs';

// Synthetic feed sightings only — no real prices are ever committed.
const obs = (overrides = {}) => ({
  retailer: 'Test Retailer',
  url: 'https://example.com/test-scent',
  sizeMl: 100,
  price: 100,
  currency: 'GBP',
  observedAt: '2027-02-08',
  source: 'feed',
  ...overrides,
});
// Fixture sightings sit in February 2027; summaries and alerts are
// judged as of just after them, never the wall clock.
const now = new Date('2027-02-15T12:00:00');

test('validPriceObservation accepts a feed sighting and rejects hand-added or malformed ones', () => {
  assert.equal(validPriceObservation(obs()), true);
  assert.equal(validPriceObservation(obs({ sizeMl: null, url: '' })), true);
  assert.equal(validPriceObservation(obs({ source: 'manual' })), false);
  assert.equal(validPriceObservation(obs({ currency: 'USD' })), false);
  assert.equal(validPriceObservation(obs({ price: 0 })), false);
  assert.equal(validPriceObservation(obs({ price: -5 })), false);
  assert.equal(validPriceObservation(obs({ observedAt: '08/02/2027' })), false);
  assert.equal(validPriceObservation(obs({ url: 'http://example.com/x' })), false);
  assert.equal(validPriceObservation(obs({ retailer: '  ' })), false);
  assert.equal(validPriceObservation(null), false);
  // A sub-penny price rounds to £0.00: not a sighting, never stored.
  assert.equal(validPriceObservation(obs({ price: 0.001 })), false);
  assert.deepEqual(normalisePriceHistory([obs({ price: 0.001 })]), []);
  // Retailer links carry no credentials, same rule as wishlist links.
  assert.equal(validPriceObservation(obs({ url: 'https://user:pass@example.com/x' })), false);
});

test('normalisePriceHistory sorts, dedupes, drops invalid rows and caps', () => {
  const history = normalisePriceHistory([
    obs({ observedAt: '2027-02-10', price: 90 }),
    obs({ observedAt: '2027-02-08', price: 100 }),
    obs({ observedAt: '2027-02-08', price: 100 }),
    obs({ price: -1 }),
    'junk',
  ]);
  assert.deepEqual(history.map(o => o.price), [100, 90]);
  assert.deepEqual(normalisePriceHistory(null), []);
  const many = Array.from({ length: PRICE_HISTORY_CAP + 20 }, (_, i) => obs({
    price: 100 + i,
    observedAt: `2027-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
  }));
  assert.equal(normalisePriceHistory(many).length, PRICE_HISTORY_CAP);
});

test('appendPriceObservation records movement, not polling, and never mutates', () => {
  const start = [obs()];
  const unchanged = appendPriceObservation(start, obs({ observedAt: '2027-02-09' }));
  assert.equal(unchanged.length, 1);
  const moved = appendPriceObservation(start, obs({ observedAt: '2027-02-09', price: 85 }));
  assert.deepEqual(moved.map(o => o.price), [100, 85]);
  assert.equal(start.length, 1);
  assert.equal(appendPriceObservation(start, obs({ source: 'manual', price: 1 })).length, 1);
  // A different retailer at the same price is a new sighting.
  assert.equal(appendPriceObservation(start, obs({ retailer: 'Other Retailer' })).length, 2);
});

test('pricePerMl needs a stated size', () => {
  assert.equal(pricePerMl(obs({ price: 86, sizeMl: 100 })), 0.86);
  assert.equal(pricePerMl(obs({ sizeMl: null })), null);
  assert.equal(pricePerMl(null), null);
});

test('priceHistorySummary reports latest, low and movement; null without feed data', () => {
  assert.equal(priceHistorySummary([]), null);
  assert.equal(priceHistorySummary(undefined), null);
  const summary = priceHistorySummary([
    obs({ observedAt: '2027-02-08', price: 100 }),
    obs({ observedAt: '2027-02-09', price: 120, retailer: 'Other Retailer' }),
    obs({ observedAt: '2027-02-10', price: 90 }),
  ], now);
  assert.equal(summary.count, 3);
  assert.equal(summary.latest.price, 90);
  assert.equal(summary.low.price, 90);
  assert.equal(summary.isLowest, true);
  assert.equal(summary.changeFromFirstPct, -10);
  assert.equal(summary.changeFromPreviousPct, -10, 'movement is within the latest retailer, not across shops');
  assert.deepEqual(summary.retailers.sort(), ['Other Retailer', 'Test Retailer']);
});

test('evaluatePriceAlert is dormant without feed data, whatever the target', () => {
  assert.deepEqual(evaluatePriceAlert({ priceHistory: [], targetPrice: 50 }), { state: 'dormant', reason: 'no-feed-data' });
  assert.equal(evaluatePriceAlert({}).state, 'dormant');
  assert.equal(evaluatePriceAlert(null).state, 'dormant');
});

test('evaluatePriceAlert fires on target hit and on a sharp drop, else watches', () => {
  const target = evaluatePriceAlert({ targetPrice: 90, priceHistory: [obs({ price: 88 })] }, now);
  assert.equal(target.state, 'triggered');
  assert.equal(target.kind, 'target');
  const drop = evaluatePriceAlert({
    targetPrice: null,
    priceHistory: [obs({ observedAt: '2027-02-08', price: 100 }), obs({ observedAt: '2027-02-09', price: 89 })],
  }, now);
  assert.equal(drop.state, 'triggered');
  assert.equal(drop.kind, 'drop');
  assert.equal(drop.dropPct, 11);
  const watching = evaluatePriceAlert({ targetPrice: 80, priceHistory: [obs({ price: 95 })] }, now);
  assert.equal(watching.state, 'watching');
});

test('a target price is judged on the bottle size it was set for', () => {
  assert.equal(targetSizeMl({ size: '100ml' }), 100);
  assert.equal(targetSizeMl({ size: '10 cl' }), 100);
  assert.equal(targetSizeMl({ size: '3.4 fl oz' }), null);
  assert.equal(targetSizeMl({ size: '' }), null);
  // A cheap 30ml sighting does not meet a 100ml target.
  const wrongSize = evaluatePriceAlert({
    size: '100ml', targetPrice: 90,
    priceHistory: [obs({ price: 40, sizeMl: 30 })],
  }, now);
  assert.equal(wrongSize.state, 'watching');
  // A later wrong-size sighting does not bury a right-size hit.
  const buried = evaluatePriceAlert({
    size: '100ml', targetPrice: 90,
    priceHistory: [
      obs({ observedAt: '2027-02-08', price: 88, sizeMl: 100 }),
      obs({ observedAt: '2027-02-09', price: 120, sizeMl: 30 }),
    ],
  }, now);
  assert.equal(buried.state, 'triggered');
  assert.equal(buried.kind, 'target');
  assert.equal(buried.latest.sizeMl, 100);
  // No stated size keeps the old any-size reading.
  assert.equal(evaluatePriceAlert({
    size: '', targetPrice: 90, priceHistory: [obs({ price: 40, sizeMl: 30 })],
  }, now).state, 'triggered');
});

test('wishlistPriceAlerts is dormant until any item has feed history', () => {
  const empty = wishlistPriceAlerts([{ id: 'a', priceHistory: [] }, { id: 'b' }]);
  assert.equal(empty.dormant, true);
  assert.equal(empty.triggered.length, 0);
  const live = wishlistPriceAlerts([
    { id: 'a', targetPrice: 90, priceHistory: [obs({ price: 85 })] },
    { id: 'b', priceHistory: [] },
  ], now);
  assert.equal(live.dormant, false);
  assert.equal(live.triggered.length, 1);
  assert.equal(live.triggered[0].item.id, 'a');
});

test('applyFeedObservations only touches matched items and counts what it did', () => {
  const items = [
    { id: 'wish-a', catalogueId: 'scent-a', priceHistory: [] },
    { id: 'wish-b', catalogueId: 'scent-b', priceHistory: [] },
    { id: 'wish-c', catalogueId: null, priceHistory: [] },
  ];
  const result = applyFeedObservations(items, {
    'scent-a': [obs(), obs({ observedAt: '2027-02-09' }), obs({ price: -1 })],
    'unknown-scent': [obs()],
  });
  assert.equal(result.applied, 1);
  assert.equal(result.ignored, 2);
  assert.equal(result.items[0].priceHistory.length, 1);
  assert.equal(result.items[1].priceHistory.length, 0);
  assert.equal(items[0].priceHistory.length, 0, 'input items are not mutated');
  assert.deepEqual(applyFeedObservations(null, null), { items: [], applied: 0, ignored: 0 });
});

test('movement and drop alerts compare one bottle size only', () => {
  // A 30ml sighting after a 100ml one is a different product, not a
  // 60% drop, a new low, or a fall since the first sighting.
  const mixed = [
    obs({ observedAt: '2027-02-08', price: 100, sizeMl: 100 }),
    obs({ observedAt: '2027-02-09', price: 40, sizeMl: 30 }),
  ];
  const summary = priceHistorySummary(mixed, now);
  assert.equal(summary.count, 1);
  assert.equal(summary.totalCount, 2);
  assert.equal(summary.changeFromFirstPct, null);
  assert.equal(summary.changeFromPreviousPct, null);
  assert.equal(evaluatePriceAlert({ targetPrice: null, priceHistory: mixed }, now).state, 'watching');
  // The same fall within one size still fires, skipping other sizes.
  const real = [...mixed, obs({ observedAt: '2027-02-10', price: 85, sizeMl: 100 })];
  const drop = evaluatePriceAlert({ targetPrice: null, priceHistory: real }, now);
  assert.equal(drop.kind, 'drop');
  assert.equal(drop.dropPct, 15);
  assert.equal(priceHistorySummary(real, now).changeFromFirstPct, -15);
});

test('a sighting dated on a day that does not exist is invalid', () => {
  assert.equal(validPriceObservation(obs({ observedAt: '2027-02-31' })), false);
  assert.equal(validPriceObservation(obs({ observedAt: '2027-02-29' })), false);
  assert.equal(validPriceObservation(obs({ observedAt: '2028-02-29' })), true);
});

test('a future-dated sighting fires nothing until its day arrives', () => {
  const history = [obs({ observedAt: '2027-02-08', price: 100 }),
    obs({ observedAt: '2027-03-01', price: 50 })];
  assert.equal(priceHistorySummary(history, now).latest.price, 100);
  assert.equal(evaluatePriceAlert({ targetPrice: 90, priceHistory: history }, now).state, 'watching');
  const march = new Date('2027-03-02T12:00:00');
  assert.equal(evaluatePriceAlert({ targetPrice: 90, priceHistory: history }, march).kind, 'target');
});

test('applyFeedObservations survives junk items in the list', () => {
  const result = applyFeedObservations([null, 'x', { id: 'a', catalogueId: 'nope' }], {});
  assert.equal(result.items.length, 3);
  assert.equal(result.applied, 0);
});

test('a cheaper second retailer is not a price drop', () => {
  const history = [
    obs({ observedAt: '2027-02-08', price: 100 }),
    obs({ observedAt: '2027-02-09', price: 80, retailer: 'Other Retailer' }),
  ];
  assert.equal(evaluatePriceAlert({ targetPrice: null, priceHistory: history }, now).state, 'watching');
  const summary = priceHistorySummary(history, now);
  assert.equal(summary.low.price, 80, 'the lowest sighting still spans retailers');
  assert.equal(summary.changeFromFirstPct, null);
  assert.equal(summary.changeFromPreviousPct, null);
});

test('a sighting applied at the history cap counts as applied', () => {
  const history = Array.from({ length: 120 }, (_, i) => obs({
    price: 50 + i,
    observedAt: `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`,
  }));
  const result = applyFeedObservations(
    [{ id: 'w1', catalogueId: 'x', priceHistory: history }],
    { x: [obs({ price: 999, observedAt: '2026-12-30' })] });
  assert.equal(result.applied, 1);
  assert.equal(result.ignored, 0);
  assert.equal(result.items[0].priceHistory.length, 120);
  assert.equal(result.items[0].priceHistory.at(-1).price, 999);
});

test('retailer spellings, junk targets and a broken clock stay honest', () => {
  const now = new Date('2026-12-31T12:00:00');
  const summary = priceHistorySummary([
    obs({ retailer: 'Boots', price: 50, observedAt: '2026-12-01' }),
    obs({ retailer: 'boots', price: 49, observedAt: '2026-12-02' }),
  ], now);
  assert.deepEqual(summary.retailers, ['boots']);
  assert.equal(evaluatePriceAlert(
    { targetPrice: Infinity, priceHistory: [obs({ price: 50, observedAt: '2026-12-01' })] }, now).state, 'watching');
  assert.equal(priceHistorySummary([obs({ observedAt: '2999-01-01' })], new Date('junk')), null);
});

test('summary states how old the latest sighting is',()=>{
  // A lowest-ever sighting from long ago is not a price "now":
  // the summary carries its age so the card can say when it was seen.
  const history=[obs({observedAt:'2024-01-01',price:120}),obs({observedAt:'2024-02-01',price:90})];
  const summary=priceHistorySummary(history,new Date('2027-01-01T12:00:00'));
  assert.equal(summary.isLowest,true);
  assert.equal(summary.ageDays,1065);
  assert.equal(priceHistorySummary([obs()],now).ageDays,7);
});

test('the feed price line never prints a null movement', () => {
  // Two retailers, one sighting each: there is no same-retailer
  // movement to report, and the card once printed "null% since
  // first seen" for exactly this shape.
  const history = [
    { retailer: 'Shop A', url: '', sizeMl: 100, price: 100, currency: 'GBP', observedAt: '2026-12-01', source: 'feed' },
    { retailer: 'Shop B', url: '', sizeMl: 100, price: 80, currency: 'GBP', observedAt: '2026-12-20', source: 'feed' },
  ];
  const summary = priceHistorySummary(history, new Date('2027-01-01T12:00:00'));
  const line = priceHistoryLine(summary, { state: 'watching' });
  assert.doesNotMatch(line, /null|NaN|undefined/);
  assert.match(line, /lowest £80\.00/);
  assert.doesNotMatch(line, /since first seen/);
});
