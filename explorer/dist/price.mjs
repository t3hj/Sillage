// Price intelligence model: validated feed observations, capped history,
// price-per-ml and alerts. No feed is connected yet and no price is ever
// added by hand, so histories stay empty rather than inventing prices.

export const PRICE_CURRENCY = 'GBP';
export const PRICE_HISTORY_CAP = 120; // ~4 months of daily sightings
export const DROP_ALERT_PCT = 10; // alert on a >=10% fall from the prior sighting

const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.getPrototypeOf(value) === Object.prototype;
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
// Date.parse rolls 31 February over to 3 March; the stated day must exist.
const isoDate = value => {
  const m = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const month = +m[2], day = +m[3];
  return month >= 1 && month <= 12 && day >= 1
    && day <= new Date(Date.UTC(+m[1], month, 0)).getUTCDate();
};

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
// Movement is only ever measured within one bottle size: a 30ml sighting
// after a 100ml one is a different product, not a 60% drop or a new low.
// The series is the latest sighting's size (null size only compares with
// null size, where the feed never stated one).
const sameSizeSeries = entries => {
  const latest = entries[entries.length - 1];
  return entries.filter(o => o.sizeMl === latest.sizeMl);
};

// A future-dated sighting is not evidence yet: kept, but it cannot
// become the latest price or fire an alert until its day arrives.
const sightingsToDate = (history, now = new Date()) => {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return normalisePriceHistory(history).filter(o => o.observedAt <= today);
};

export function priceHistorySummary(history, now = new Date()) {
  const entries = sightingsToDate(history, now);
  if (!entries.length) return null;
  const latest = entries[entries.length - 1];
  const series = sameSizeSeries(entries);
  const first = series[0];
  const previous = series.length > 1 ? series[series.length - 2] : null;
  const low = series.reduce((best, o) => (o.price < best.price ? o : best), series[0]);
  const changePct = (from, to) => (from ? Math.round(((to - from) / from) * 1000) / 10 : null);
  return {
    count: series.length,
    totalCount: entries.length,
    latest,
    latestPerMl: pricePerMl(latest),
    low,
    isLowest: latest.price <= low.price,
    changeFromFirstPct: series.length > 1 ? changePct(first.price, latest.price) : null,
    changeFromPreviousPct: previous ? changePct(previous.price, latest.price) : null,
    retailers: [...new Set(series.map(o => o.retailer))],
  };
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
  const series = sameSizeSeries(entries);
  const previous = series.length > 1 ? series[series.length - 2] : null;
  const target = typeof item.targetPrice === 'number' ? item.targetPrice : null;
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
