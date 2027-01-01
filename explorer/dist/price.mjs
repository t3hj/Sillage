// Price intelligence model: validated feed observations, capped history,
// price-per-ml and alerts. No feed is connected yet and no price is ever
// added by hand, so histories stay empty rather than inventing prices.

export const DROP_ALERT_PCT = 10; // alert on a >=10% fall from the prior sighting

const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;

// Observation validation and history cleaning live in wishlist.mjs, which
// normalises on first paint; this module loads lazily with the wishlist
// view and must not be dragged into the initial download by that import.
import { normalisePriceHistory, normalisePriceObservation } from './wishlist.mjs';
export { PRICE_HISTORY_CAP, normalisePriceHistory, normalisePriceObservation,
  validPriceObservation } from './wishlist.mjs';

// Append one feed sighting. An unchanged price from the same retailer and
// size as the latest sighting adds nothing — history records movement, not
// polling. Returns a new array; the input is never mutated.
export function appendPriceObservation(history, obs) {
  const base = normalisePriceHistory(history);
  const next = normalisePriceObservation(obs);
  if (!next) return base;
  const latestSame = [...base].reverse().find(o => o.retailer.toLowerCase() === next.retailer.toLowerCase() && o.sizeMl === next.sizeMl);
  if (latestSame && latestSame.price === next.price && next.observedAt >= latestSame.observedAt) return base;
  return normalisePriceHistory([...base, next]);
}

export function pricePerMl(obs) {
  const valid = normalisePriceObservation(obs);
  if (!valid || !valid.sizeMl) return null;
  return Math.round((valid.price / valid.sizeMl) * 10000) / 10000;
}

// What the wishlist card shows. Null when no feed has ever seen the scent —
// the card then says so instead of inventing a price.
// Movement is only ever measured within one bottle size: a 30ml sighting
// after a 100ml one is a different product, not a 60% drop or a new low.
// The series is the latest sighting's size (null size only compares with
// null size, where the feed never stated one).
const sameSizeSeries = entries => {
  const latest = entries[entries.length - 1];
  return entries.filter(o => o.sizeMl === latest.sizeMl);
};

// Movement is only ever measured at one retailer, too: £80 at a second
// shop after £100 at the first is a cheaper shop, not a 20% price
// drop, and the alert must not announce it as one. The lowest sighting
// still spans retailers — that is a fact about what was seen.
const sameRetailerSeries = entries => {
  const latest = entries[entries.length - 1];
  return entries.filter(o => o.sizeMl === latest.sizeMl
    && o.retailer.toLowerCase() === latest.retailer.toLowerCase());
};

// A future-dated sighting is not evidence yet: kept, but it cannot
// become the latest price or fire an alert until its day arrives.
const sightingsToDate = (history, now = new Date()) => {
  // A broken clock must not let future sightings in as today's price.
  if (!Number.isFinite(now?.getTime?.())) now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return normalisePriceHistory(history).filter(o => o.observedAt <= today);
};

export function priceHistorySummary(history, now = new Date()) {
  const entries = sightingsToDate(history, now);
  if (!entries.length) return null;
  const latest = entries[entries.length - 1];
  const series = sameSizeSeries(entries);
  const movement = sameRetailerSeries(entries);
  const first = movement[0];
  const previous = movement.length > 1 ? movement[movement.length - 2] : null;
  const low = series.reduce((best, o) => (o.price < best.price ? o : best), series[0]);
  const changePct = (from, to) => (from ? Math.round(((to - from) / from) * 1000) / 10 : null);
  const today = Number.isFinite(now?.getTime?.()) ? now : new Date();
  return {
    // How old the latest sighting is, in calendar days: a low seen
    // years ago must not read as a price available now.
    ageDays: Math.max(0, Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
      - Date.parse(latest.observedAt)) / 86400000)),
    count: series.length,
    totalCount: entries.length,
    latest,
    latestPerMl: pricePerMl(latest),
    low,
    isLowest: latest.price <= low.price,
    changeFromFirstPct: movement.length > 1 ? changePct(first.price, latest.price) : null,
    changeFromPreviousPct: previous ? changePct(previous.price, latest.price) : null,
    retailers: [...new Map(series.map(o => [o.retailer.toLowerCase(), o.retailer])).values()],
  };
}

// The wishlist card's feed line, built here so it can be tested:
// movement is same-retailer only, so a second shop's first sighting
// has a lowest price to report but no percentage — the card once
// printed "null% since first seen" for that shape.
export function priceHistoryLine(history, alert) {
  if (!history) return 'No feed price yet — alerts stay dormant until a retailer feed connects.';
  const { latest } = history;
  return `Feed price £${latest.price.toFixed(2)}`
    + `${latest.sizeMl ? ` · ${latest.sizeMl}ml` : ''}`
    + `${history.latestPerMl ? ` · £${history.latestPerMl.toFixed(2)}/ml` : ''}`
    + ` at ${latest.retailer} · seen ${latest.observedAt}`
    + `${history.count > 1 ? ` · lowest £${history.low.price.toFixed(2)}${history.isLowest && history.ageDays === 0 ? ' (today)' : ''}` : ''}`
    + `${history.changeFromFirstPct !== null ? ` · ${history.changeFromFirstPct > 0 ? '+' : ''}${history.changeFromFirstPct}% since first seen at ${latest.retailer}` : ''}`
    + `${alert?.state === 'triggered' ? ' · alert: at your target or a sharp drop' : ''}`;
}

// Alert evaluation, in-app only: the alert channel (email vs in-app) is an
// open product decision, so this computes what *would* fire and the UI
// shows it on the wishlist. Nothing is sent anywhere.
// Fires when the latest feed price is at/under the user's target, or has
// fallen DROP_ALERT_PCT or more from the previous sighting.
// The size the target was set for, read from the wishlist item's own
// size text ("100ml", "10cl"). Metric only: a fluid-ounce conversion
// would not match a retailer's stated millilitres exactly, so an
// ounce size stays unstated rather than guessed.
export function targetSizeMl(item) {
  const match = typeof item?.size === 'string'
    && /^\s*(\d+(?:\.\d+)?)\s*(ml|cl|l)\b/i.exec(item.size);
  if (!match) return null;
  const ml = Number(match[1]) * { ml: 1, cl: 10, l: 1000 }[match[2].toLowerCase()];
  return ml > 0 && ml <= 2000 ? ml : null;
}

export function evaluatePriceAlert(item, now = new Date()) {
  const entries = sightingsToDate(item?.priceHistory, now);
  if (!entries.length) return { state: 'dormant', reason: 'no-feed-data' };
  const latest = entries[entries.length - 1];
  const series = sameRetailerSeries(entries);
  const previous = series.length > 1 ? series[series.length - 2] : null;
  const target = Number.isFinite(item.targetPrice) && item.targetPrice > 0 ? item.targetPrice : null;
  // A target set for the 100ml bottle is not met by a cheap 30ml
  // sighting, and a later wrong-size sighting must not bury an
  // earlier right-size hit: judge the latest sighting of the size
  // the target names. No stated size, no size test.
  const sizeMl = targetSizeMl(item);
  const targetSeries = sizeMl === null ? entries : entries.filter(o => o.sizeMl === sizeMl);
  const latestForTarget = targetSeries[targetSeries.length - 1];
  if (target !== null && latestForTarget && latestForTarget.price <= target) {
    return { state: 'triggered', kind: 'target', latest: latestForTarget, target, sizeMl };
  }
  if (previous && latest.price <= previous.price * (1 - DROP_ALERT_PCT / 100)) {
    return {
      state: 'triggered',
      kind: 'drop',
      latest,
      previous,
      dropPct: Math.round(((previous.price - latest.price) / previous.price) * 1000) / 10,
    };
  }
  return { state: 'watching', latest, target, sizeMl };
}

// Whole-wishlist alert picture for the panel above the grid. Dormant until
// at least one item has feed history.
export function wishlistPriceAlerts(items, now = new Date()) {
  const evaluated = (Array.isArray(items) ? items : []).map(item => ({ item, alert: evaluatePriceAlert(item, now) }));
  return {
    dormant: evaluated.every(({ alert }) => alert.state === 'dormant'),
    triggered: evaluated.filter(({ alert }) => alert.state === 'triggered'),
    watching: evaluated.filter(({ alert }) => alert.state === 'watching').length,
  };
}

// The ingest seam a feed job will call: observations keyed by catalogue id,
// applied to matching wishlist items only. Unknown ids and invalid rows are
// ignored and counted, never guessed onto a scent. Pure — returns new items.
export function applyFeedObservations(items, observationsByCatalogueId) {
  const source = plain(observationsByCatalogueId) ? observationsByCatalogueId : {};
  let applied = 0;
  let ignored = 0;
  const next = (Array.isArray(items) ? items : []).map(item => {
    if (!item || typeof item !== 'object') return item;
    const rows = item.catalogueId ? source[item.catalogueId] : null;
    if (!Array.isArray(rows)) return item;
    let history = normalisePriceHistory(item.priceHistory);
    for (const row of rows) {
      history = appendPriceObservation(history, row);
      // At the history cap an applied sighting pushes the oldest out,
      // so length alone calls it ignored. Presence is the test: the
      // sighting is in the history it was applied to.
      const clean = normalisePriceObservation(row);
      const present = clean && history.some(o => o.retailer.toLowerCase() === clean.retailer.toLowerCase()
        && o.sizeMl === clean.sizeMl && o.price === clean.price && o.observedAt === clean.observedAt);
      if (present) applied += 1; else ignored += 1;
    }
    return { ...item, priceHistory: history };
  });
  return { items: next, applied, ignored };
}
