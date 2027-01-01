// Share cards drawn on device from the wearer's own records, demo bottles
// stripped first. No account details, ids, dates or journal notes on them:
// the scent-of-the-day card only carries a date when the caller passes a
// date label explicitly, and a bottle photo only when a verified photo URL
// and its credit are both supplied. Text and notes carry the card otherwise.
import { tasteProfile } from './discovery.mjs';
import { noteKey } from './engine.mjs';
import { isRealDateTime, firstRating } from './journal.mjs';
import { wearInsights } from './insights.mjs';
import { isDemoRecord, withoutDemoJournal, withoutDemoRecords } from './demo-wardrobe.mjs';

export const shareCardSize = { width: 1080, height: 1350 };
export const shareCardFileName = 'sillage-taste-card.png';
export const sotdCardFileName = 'sillage-scent-of-the-day.png';
export const wrappedCardFileName = 'sillage-wrapped.png';

const footer = 'Made on my device with Sillage — my wardrobe, not a forum.';
const clean = (value, limit = 60) => {
  // As in community.mjs: no bidi/control disguise on a shared card,
  // and truncation by code point so an emoji is never split.
  const text = (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  const points = [...text];
  return points.length > limit ? `${points.slice(0, limit - 1).join('').trimEnd()}…` : text;
};
const familyLabel = label => (label === 'Oriental' ? 'Amber' : label);
const percent = share => `${Math.round((Number.isFinite(share) ? share : 0) * 100)}%`;
const wearsLabel = count => `${count} ${count === 1 ? 'wear' : 'wears'}`;

// Listed notes for a catalogue profile, opening to dry-down, de-duplicated
// by canonical note, so Cedar in one tier and Cedarwood in another (or
// Tiaré beside Tiare) is one note on the card, as everywhere else.
// A profile whose notes are not verified contributes none — never inferred.
function profileNotes(profile, limit = 5) {
  if (!profile || profile.notesUnavailable) return [];
  const seen = new Set(), notes = [];
  for (const list of [profile.topNotes, profile.middleNotes, profile.baseNotes]) {
    for (const note of Array.isArray(list) ? list : []) {
      const label = clean(note, 40), key = noteKey(label);
      if (label && !seen.has(key)) { seen.add(key); notes.push(label); }
    }
  }
  return notes.slice(0, limit);
}

const profileFor = (catalogue, catalogueId) => (Array.isArray(catalogue) && catalogueId
  ? catalogue.find(profile => profile?.id === catalogueId)
    || catalogue.find(profile => Array.isArray(profile?.aliases)
      && profile.aliases.includes(catalogueId)) || null
  : null);

export function buildShareCard({ catalogue = [], collection = [], journal = null, wishlist = [] } = {}) {
  const records = withoutDemoRecords(collection)
    .filter(record => record && (!record.productType || record.productType === 'fragrance'));
  const realJournal = withoutDemoJournal(journal) || { ratings: {}, entries: [] };
  const taste = tasteProfile({ catalogue, collection: records, journal: realJournal, wishlist });
  const insights = wearInsights(realJournal, records, { windowDays: null, catalogue });

  const stats = [
    { label: records.length === 1 ? 'bottle owned' : 'bottles owned', value: String(records.length) },
    { label: insights.totalWears === 1 ? 'wear logged' : 'wears logged', value: String(insights.totalWears) },
    { label: insights.daysWithScent === 1 ? 'day with a scent' : 'days with a scent', value: String(insights.daysWithScent) },
  ];

  return {
    hasData: taste.hasData || records.length > 0 || insights.totalWears > 0,
    brand: 'SILLAGE',
    title: 'What my shelf says',
    stats,
    topNotes: taste.topNotes.slice(0, 5).map(note => ({ label: clean(note.note), detail: percent(note.share) })),
    topFamilies: taste.topFamilies.slice(0, 3).map(family => ({ label: clean(familyLabel(family.label)), detail: percent(family.share) })),
    topSeasons: taste.topSeasons.slice(0, 2).map(season => ({ label: clean(season.label), detail: percent(season.share) })),
    topWorn: insights.mostWorn.slice(0, 3).map(worn => ({
      label: clean(worn.name),
      detail: [clean(worn.brand), wearsLabel(worn.count)].filter(Boolean).join(' · '),
    })).filter(row => row.label),
    footer,
  };
}

// A bottle photo reaches a card only with a usable URL (https or a
// same-site path, as in the verified photo feed), a credit to print
// under it and a recorded licence. A share card is redistributed, so
// the licence travels with the credit — and a legacy photo whose
// licence was never recorded does not go on a card at all, however
// well credited it is in the catalogue. Anything missing, or a photo
// marked unverified, means the card stays text-only — a bottle is
// never invented to fill the space.
function gatedPhoto(photo, photoUrl, photoCredit, photoLicence) {
  const fromObject = photo && typeof photo === 'object' && !Array.isArray(photo);
  if (fromObject && photo.verified === false) return null;
  // Prefer the same-site path from the verified photo feed over its remote
  // source URL, so the canvas stays untainted and works offline.
  const candidate = fromObject ? photo.path || photo.url : photoUrl;
  const url = typeof candidate === 'string' ? candidate.trim() : '';
  const credit = clean(fromObject ? photo.credit : photoCredit, 80);
  const licence = clean(fromObject ? photo.licence : photoLicence, 80);
  const usable = (/^https:\/\/\S+$/.test(url) && !/^https:\/\/[^/]*@/.test(url))
    || (/^(?!\/\/)[a-z0-9._~/-]+$/i.test(url) && !url.split('/').includes('..'));
  // A licence is a licence, not any string in the field: a card is
  // redistributed, so only a recognisable open licence or a recorded
  // permission lets the photo travel.
  const licensed = /^(cc0|cc by(-sa|-nd|-nc|-nc-sa|-nc-nd)?( \d(\.\d)?)?|public domain|used with permission)\b/i
    .test(licence);
  return usable && credit && licensed ? { url, credit, licence } : null;
}

const photoCreditLine = photo => `Photo: ${photo.credit} (${photo.licence})`;

// Ratings are whole stars 1-5. A stored 9 once printed as five stars
// on the card, and 4.5 as a rating nobody gave; junk reads unrated,
// and never hides a real rating filed under another id.
const validRating = value => (Number.isInteger(value) && value >= 1 && value <= 5
  ? value : null);

// Scent of the day, from one journal entry (today's or the latest wear) or
// a collection record, with notes from its catalogue profile. The entry's
// own note, id and timestamp never carry over; occasion and weather do,
// since the wearer chose to share the wear. `dateLabel` is the only way a
// date appears, and only when the caller passes one explicitly.
export function buildSotdCard({
  entry = null, record = null, profile = null, catalogue = [], journal = null,
  rating, notes, photo = null, photoUrl, photoCredit, photoLicence, dateLabel,
} = {}) {
  const empty = {
    kind: 'sotd', hasData: false, brand: 'SILLAGE', title: 'Scent of the day',
    name: '', scentBrand: '', notes: [], rating: null, occasion: '', weather: '',
    dateLabel: null, photo: null, footer,
  };
  if (isDemoRecord(record) || (entry && typeof entry.recordId === 'string' && entry.recordId.startsWith('demo-'))) {
    return empty;
  }
  const name = clean(entry?.name || record?.name || profile?.name, 80);
  if (!name) return empty;
  const scentProfile = profile || profileFor(catalogue, entry?.catalogueId || record?.catalogueId);
  const ratings = journal?.ratings && typeof journal.ratings === 'object' ? journal.ratings : {};
  const weather = clean(entry?.weather, 40);
  return {
    ...empty,
    hasData: true,
    name,
    scentBrand: clean(entry?.brand || record?.brand || scentProfile?.brand, 60),
    notes: Array.isArray(notes)
      ? [...new Map(notes.map(note => clean(note, 40)).filter(Boolean)
          .map(label => [noteKey(label), label])).values()].slice(0, 5)
      : profileNotes(scentProfile),
    rating: validRating(rating) ?? (firstRating(ratings,
      [entry?.recordId, record?.id, scentProfile?.id,
        entry?.catalogueId, record?.catalogueId]) || null),
    occasion: clean(entry?.occasion, 40),
    weather: weather === 'Not recorded' ? '' : weather,
    dateLabel: clean(dateLabel, 40) || null,
    photo: gatedPhoto(photo, photoUrl, photoCredit, photoLicence),
  };
}

// Wrapped: the wearer's own journal only, demo wears stripped, all time.
// Totals, distinct scents, most worn and the notes those wears actually
// carried (from catalogue profiles, counted once per wear).
export function buildWrappedCard({ catalogue = [], collection = [], journal = null, label, now = new Date() } = {}) {
  const demoIds = new Set((Array.isArray(collection) ? collection : [])
    .filter(isDemoRecord).map(record => record.id));
  // withoutDemoJournal passes junk through untouched; the card must
  // stand on it like every other builder, not throw on .entries.
  const stripped = withoutDemoJournal(journal);
  const realJournal = stripped && typeof stripped === 'object'
    ? { ...stripped, entries: Array.isArray(stripped.entries) ? stripped.entries : [] }
    : { ratings: {}, entries: [] };
  // Future and impossible wears are not evidence yet; counting them here
  // while wearInsights excludes them made the card contradict itself.
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const entries = realJournal.entries.filter(entry => entry
    && clean(entry.name, 80) && !demoIds.has(entry.recordId)
    && isRealDateTime(entry.when) && Date.parse(entry.when) < endOfToday);
  const records = withoutDemoRecords(collection)
    .filter(record => record && (!record.productType || record.productType === 'fragrance'));
  const insights = wearInsights({ ...realJournal, entries }, records, { windowDays: null });
  // Canonical id, so wears filed under a profile's old id and its
  // current one are one scent on the card, not two.
  const catalogueIdOf = entry => profileFor(catalogue, entry.catalogueId
    || records.find(record => record.id === entry.recordId)?.catalogueId)?.id
    || entry.catalogueId || null;

  const byScent = new Map(), noteCounts = new Map();
  for (const entry of entries) {
    const catalogueId = catalogueIdOf(entry);
    const key = catalogueId || `${clean(entry.name).toLowerCase()}|${clean(entry.brand).toLowerCase()}`;
    const scent = byScent.get(key) || { name: clean(entry.name, 80), brand: clean(entry.brand), count: 0 };
    scent.count += 1;
    if (!scent.brand) scent.brand = clean(entry.brand);
    byScent.set(key, scent);
    for (const note of profileNotes(profileFor(catalogue, catalogueId), Infinity)) {
      const key = noteKey(note);
      const row = noteCounts.get(key) || { label: note, count: 0 };
      row.count += 1;
      noteCounts.set(key, row);
    }
  }
  const byCountThenName = (a, b) => b.count - a.count || a.label.localeCompare(b.label);

  return {
    kind: 'wrapped',
    hasData: entries.length > 0,
    brand: 'SILLAGE',
    title: clean(label, 30) || 'My fragrance wrapped',
    stats: [
      { label: entries.length === 1 ? 'wear logged' : 'wears logged', value: String(entries.length) },
      { label: byScent.size === 1 ? 'scent worn' : 'scents worn', value: String(byScent.size) },
      { label: insights.daysWithScent === 1 ? 'day with a scent' : 'days with a scent', value: String(insights.daysWithScent) },
    ],
    mostWorn: [...byScent.values()]
      .map(scent => ({ label: scent.name, detail: [scent.brand, wearsLabel(scent.count)].filter(Boolean).join(' · '), count: scent.count }))
      .sort(byCountThenName).slice(0, 3)
      .map(({ label: rowLabel, detail }) => ({ label: rowLabel, detail })),
    topNotes: [...noteCounts.values()]
      .map(({ label, count }) => ({ label, detail: wearsLabel(count), count }))
      .sort(byCountThenName).slice(0, 5)
      .map(({ label: rowLabel, detail }) => ({ label: rowLabel, detail })),
    footer,
  };
}

export function shareCardText(card) {
  if (!card?.hasData) return 'My Sillage taste profile is still growing.';
  const line = (heading, rows) => rows.length
    ? `${heading}: ${rows.map(row => `${row.label} (${row.detail})`).join(', ')}`
    : '';
  return [
    `${card.title} — Sillage`,
    card.stats.map(stat => `${stat.value} ${stat.label}`).join(' · '),
    line('Notes I reach for', card.topNotes),
    line('Families', card.topFamilies),
    line('Most worn', card.topWorn),
  ].filter(Boolean).join('\n');
}

const ratingText = rating => `My rating ${Number.isInteger(rating) ? rating : rating.toFixed(1)} / 5`;

export function sotdCardText(card) {
  if (!card?.hasData) return 'No scent of the day logged yet.';
  return [
    `Scent of the day — ${[card.scentBrand, card.name].filter(Boolean).join(' ')}`,
    card.notes.length ? card.notes.join(' · ') : '',
    [card.rating ? ratingText(card.rating) : '', card.occasion, card.weather, card.dateLabel]
      .filter(Boolean).join(' · '),
    card.photo ? photoCreditLine(card.photo) : '',
    'Tracked in Sillage — my wardrobe, not a forum.',
  ].filter(Boolean).join('\n');
}

export function wrappedCardText(card) {
  if (!card?.hasData) return 'My Sillage wrapped is still growing — no wears logged yet.';
  const line = (heading, rows) => rows.length
    ? `${heading}: ${rows.map(row => `${row.label} (${row.detail})`).join(', ')}`
    : '';
  return [
    `${card.title} — Sillage`,
    card.stats.map(stat => `${stat.value} ${stat.label}`).join(' · '),
    line('Most worn', card.mostWorn),
    line('Top notes', card.topNotes),
  ].filter(Boolean).join('\n');
}

// Drawing helpers shared by every card, so they all wear the app's
// near-black green, gold and cream style. Kept separate from the models so tests can
// drive them with a recording fake; the app passes a real canvas sized
// to shareCardSize.
const ink = '#f4f1e8', muted = '#b3bda6', accent = '#d9b45c', forest = '#1d5c3d';
const left = 84, right = shareCardSize.width - 84;

function paintBackdrop(ctx) {
  const { width, height } = shareCardSize;
  ctx.fillStyle = '#0a0f0c';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = forest;
  ctx.beginPath();
  ctx.arc(width - 120, 150, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a0f0c';
  ctx.beginPath();
  ctx.arc(width - 120, 150, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.textBaseline = 'alphabetic';
}

function paintHeader(ctx, card) {
  let y = 124;
  ctx.fillStyle = accent;
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText(card.brand, left, y);
  y += 84;
  ctx.fillStyle = ink;
  ctx.font = '700 76px Georgia, serif';
  ctx.fillText(card.title, left, y);
  y += 58;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + 120, y);
  ctx.stroke();
  return y;
}

function paintFooter(ctx, card) {
  ctx.fillStyle = muted;
  ctx.font = '400 30px system-ui, sans-serif';
  ctx.fillText(card.footer, left, shareCardSize.height - 84);
}

function paintStats(ctx, stats, y) {
  const column = (right - left) / stats.length;
  stats.forEach((stat, index) => {
    const x = left + index * column;
    ctx.fillStyle = ink;
    ctx.font = '700 72px system-ui, sans-serif';
    ctx.fillText(stat.value, x, y);
    ctx.fillStyle = muted;
    ctx.font = '400 30px system-ui, sans-serif';
    ctx.fillText(stat.label, x, y + 46);
  });
  return y + 104;
}

// Shorten with an ellipsis at the current font so a long scent or
// brand name never prints over the detail beside it.
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let fitted = text;
  while (fitted && ctx.measureText(`${fitted}…`).width > maxWidth) {
    fitted = fitted.slice(0, -1);
  }
  return fitted ? `${fitted.trimEnd()}…` : '…';
}

function paintSection(ctx, heading, rows, y, x = left, width = right - left) {
  if (!rows.length) return y;
  ctx.fillStyle = muted;
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(heading.toUpperCase(), x, y);
  y += 46;
  for (const row of rows) {
    ctx.font = '600 32px system-ui, sans-serif';
    const detail = fitText(ctx, row.detail, width * 0.56);
    const detailWidth = ctx.measureText(detail).width;
    ctx.fillStyle = ink;
    ctx.font = '600 38px system-ui, sans-serif';
    ctx.fillText(fitText(ctx, row.label, width - detailWidth - 28), x, y);
    ctx.fillStyle = accent;
    ctx.font = '600 32px system-ui, sans-serif';
    ctx.fillText(detail, x + width - detailWidth, y);
    y += 48;
  }
  return y + 30;
}

// Word-wrap at the current font; returns the baseline after the last line.
function paintWrapped(ctx, text, y, lineHeight) {
  const words = text.split(' ');
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(trial).width > right - left) {
      ctx.fillText(line, left, y);
      line = word;
      y += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, left, y);
  return y + lineHeight;
}

export function drawShareCard(ctx, card) {
  paintBackdrop(ctx);
  let y = paintHeader(ctx, card) + 92;
  y = paintStats(ctx, card.stats, y);
  y = paintSection(ctx, 'Notes I reach for', card.topNotes, y);
  // Families and seasons share a row: stacked, a full card (five
  // notes, three families, two seasons, three most-worn) ran its
  // last section through the footer and off the bottom edge.
  if (card.topFamilies.length && card.topSeasons.length) {
    const half = (right - left - 48) / 2;
    y = Math.max(
      paintSection(ctx, 'Families', card.topFamilies, y, left, half),
      paintSection(ctx, 'Seasons', card.topSeasons, y, left + half + 48, half),
    );
  } else {
    y = paintSection(ctx, 'Families', card.topFamilies, y);
    y = paintSection(ctx, 'Seasons', card.topSeasons, y);
  }
  paintSection(ctx, 'Most worn', card.topWorn, y);
  paintFooter(ctx, card);
  return { ...shareCardSize };
}

// The photo image is loaded by the caller from card.photo.url; it is only
// painted when the card carries a gated photo, with its credit beneath.
// Without an image the card is complete as text and notes alone.
export function drawSotdCard(ctx, card, { photoImage = null } = {}) {
  paintBackdrop(ctx);
  let y = paintHeader(ctx, card) + 118;
  ctx.fillStyle = ink;
  ctx.font = '700 84px Georgia, serif';
  y = paintWrapped(ctx, card.name, y, 96);
  if (card.scentBrand) {
    ctx.fillStyle = muted;
    ctx.font = '500 44px system-ui, sans-serif';
    y = paintWrapped(ctx, card.scentBrand, y + 6, 56);
  }
  if (card.notes.length) {
    ctx.fillStyle = accent;
    ctx.font = '600 40px system-ui, sans-serif';
    y = paintWrapped(ctx, card.notes.join(' · '), y + 34, 54);
  }
  const details = [
    card.rating ? `${'★'.repeat(Math.round(card.rating))}  ${ratingText(card.rating)}` : '',
    [card.occasion, card.weather].filter(Boolean).join(' · '),
    card.dateLabel || '',
  ].filter(Boolean);
  if (details.length) {
    ctx.fillStyle = ink;
    ctx.font = '500 40px system-ui, sans-serif';
    y += 30;
    for (const line of details) y = paintWrapped(ctx, line, y, 56);
  }
  if (card.photo && photoImage) {
    const top = y + 24, room = shareCardSize.height - 170 - top;
    if (room > 200) {
      const boxHeight = Math.min(440, room), boxWidth = right - left;
      const sourceWidth = photoImage.naturalWidth || photoImage.width || boxWidth;
      const sourceHeight = photoImage.naturalHeight || photoImage.height || boxHeight;
      // Contain, never cover: cropping a square bottle photo into this
      // wide box would cut the bottle in half, and the licence credit
      // below describes the photo as supplied, not a crop of it.
      const scale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight);
      const drawnWidth = sourceWidth * scale, drawnHeight = sourceHeight * scale;
      ctx.drawImage(photoImage,
        left + (boxWidth - drawnWidth) / 2, top + (boxHeight - drawnHeight) / 2,
        drawnWidth, drawnHeight);
      ctx.fillStyle = muted;
      ctx.font = '400 26px system-ui, sans-serif';
      paintWrapped(ctx, photoCreditLine(card.photo), top + boxHeight + 40, 34);
    }
  }
  paintFooter(ctx, card);
  return { ...shareCardSize };
}

export function drawWrappedCard(ctx, card) {
  paintBackdrop(ctx);
  let y = paintHeader(ctx, card) + 110;
  y = paintStats(ctx, card.stats, y);
  y = paintSection(ctx, 'Most worn', card.mostWorn, y);
  paintSection(ctx, 'Top notes', card.topNotes, y);
  paintFooter(ctx, card);
  return { ...shareCardSize };
}
