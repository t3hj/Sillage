// Price intelligence: the feed-independent half of Sprint 5.
//
// Retailer feeds (Escentual / LOOKFANTASTIC / Cult Beauty via Awin) are
// still pending approval and no feed is connected, so nothing here fetches
// anything and no price is ever added by hand. This module is the model a
// feed will write into when one lands: validated observations, a capped
// per-item history, price-per-ml, and alert evaluation. Until then every
// wishlist item simply has an empty history and alerts stay dormant.
//
// An observation is one retailer sighting of one wishlist scent:
//   { retailer, url, sizeMl, price, currency, observedAt, source }
// source is always 'feed' — hand-typed prices keep living in the wishlist
// item's own price/targetPrice fields and never enter the history, so the
// history can be trusted as machine-observed.

export const PRICE_CURRENCY = 'GBP';
export const PRICE_HISTORY_CAP = 120; // ~4 months of daily sightings
export const DROP_ALERT_PCT = 10; // alert on a >=10% fall from the prior sighting

const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export function validPriceObservation(obs) {
  if (!plain(obs)) return false;
  if (!text(obs.retailer, 120)) return false;
  if (obs.url !== '' && !(typeof obs.url === 'string' && obs.url.length <= 500 && /^https:\/\//.test(obs.url))) return false;
  if (!(obs.sizeMl === null || (typeof obs.sizeMl === 'number' && Number.isFinite(obs.sizeMl) && obs.sizeMl > 0 && obs.sizeMl <= 2000))) return false;
  if (!(typeof obs.price === 'number' && Number.isFinite(obs.price) && obs.price > 0 && obs.price <= 100000)) return false;
  if (obs.currency !== PRICE_CURRENCY) return false;
  if (!isoDate(obs.observedAt)) return false;
  if (obs.source !== 'feed') return false;
  return true;
}

// Canonical form: trimmed retailer, price rounded to pence, size kept only
// when the feed stated one. Returns null for anything invalid.
export function normalisePriceObservation(obs) {
  if (!validPriceObservation(obs)) return null;
  return {
    retailer: obs.retailer.trim(),
    url: obs.url,
    sizeMl: obs.sizeMl,
    price: Math.round(obs.price * 100) / 100,
    currency: PRICE_CURRENCY,
    observedAt: obs.observedAt,
    source: 'feed',
  };
}

const sameSighting = (a, b) => a.retailer.toLowerCase() === b.retailer.toLowerCase()
  && a.sizeMl === b.sizeMl && a.price === b.price && a.observedAt === b.observedAt;

// A history is chronological, deduplicated, and capped to the most recent
// sightings. Invalid entries are dropped, never repaired by guessing.
export function normalisePriceHistory(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const raw of value) {
    const obs = normalisePriceObservation(raw);
    if (obs && !out.some(existing => sameSighting(existing, obs))) out.push(obs);
  }
  out.sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  return out.slice(-PRICE_HISTORY_CAP);
}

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
export function priceHistorySummary(history) {
  const entries = normalisePriceHistory(history);
  if (!entries.length) return null;
  const latest = entries[entries.length - 1];
  const first = entries[0];
  const previous = entries.length > 1 ? entries[entries.length - 2] : null;
  const low = entries.reduce((best, o) => (o.price < best.price ? o : best), entries[0]);
  const changePct = (from, to) => (from ? Math.round(((to - from) / from) * 1000) / 10 : null);
  return {
    count: entries.length,
    latest,
    latestPerMl: pricePerMl(latest),
    low,
    isLowest: latest.price <= low.price,
    changeFromFirstPct: entries.length > 1 ? changePct(first.price, latest.price) : null,
    changeFromPreviousPct: previous ? changePct(previous.price, latest.price) : null,
    retailers: [...new Set(entries.map(o => o.retailer))],
  };
}

// Alert evaluation, in-app only: the alert channel (email vs in-app) is an
// open product decision, so this computes what *would* fire and the UI
// shows it on the wishlist. Nothing is sent anywhere.
// Fires when the latest feed price is at/under the user's target, or has
// fallen DROP_ALERT_PCT or more from the previous sighting.
export function evaluatePriceAlert(item) {
  const entries = normalisePriceHistory(item?.priceHistory);
  if (!entries.length) return { state: 'dormant', reason: 'no-feed-data' };
  const latest = entries[entries.length - 1];
  const previous = entries.length > 1 ? entries[entries.length - 2] : null;
  const target = typeof item.targetPrice === 'number' ? item.targetPrice : null;
  if (target !== null && latest.price <= target) {
    return { state: 'triggered', kind: 'target', latest, target };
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
  return { state: 'watching', latest, target };
}

// Whole-wishlist alert picture for the panel above the grid. Dormant until
// at least one item has feed history.
export function wishlistPriceAlerts(items) {
  const evaluated = (Array.isArray(items) ? items : []).map(item => ({ item, alert: evaluatePriceAlert(item) }));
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
    const rows = item.catalogueId ? source[item.catalogueId] : null;
    if (!Array.isArray(rows)) return item;
    let history = normalisePriceHistory(item.priceHistory);
    for (const row of rows) {
      const before = history.length;
      history = appendPriceObservation(history, row);
      if (history.length > before) applied += 1; else ignored += 1;
    }
    return { ...item, priceHistory: history };
  });
  return { items: next, applied, ignored };
}
