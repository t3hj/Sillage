// Community-lite, honestly: shareable figures computed on device from the
// catalogue and the wearer's own records. No other users exist here, so
// nothing invents reviews, ratings or vote counts.
import { verdictLabels, normaliseVerdicts } from './verdicts.mjs';
import { withoutDemoRecords } from './demo-wardrobe.mjs';
import { estimatedFields, familyLabel, noteKey } from './engine.mjs';
import { firstRating } from './journal.mjs';

const text = value => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
const clean = (value, limit = 72) => {
  // No bidi/control disguise in shared text; cut by code point.
  const valueText = text(value)
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  const points = [...valueText];
  return points.length > limit ? `${points.slice(0, limit - 1).join('').trimEnd()}…` : valueText;
};

// FNV-1a: small, stable across devices and catalogue refreshes, so a
// date always lands on the same scent for everyone opening the app.
export function hashKey(key) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export const localDateKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Meteorological seasons, northern hemisphere — the catalogue's season
// tags are written that way, and the app is en-GB throughout.
export function seasonForDate(date = new Date()) {
  const month = date?.getMonth?.();
  // An invalid date has no season (NaN once fell through to Autumn).
  if (!Number.isInteger(month)) return '';
  if (month === 11 || month <= 1) return 'Winter';
  if (month <= 4) return 'Spring';
  if (month <= 7) return 'Summer';
  return 'Autumn';
}

const hasNotes = profile =>
  [profile?.topNotes, profile?.middleNotes, profile?.baseNotes]
    .some(notes => Array.isArray(notes) && notes.length > 0);
const named = profile => profile && text(profile.id) && text(profile.name) && text(profile.brand);

// Old ids resolve to their profile; canonical id wins a collision.
const profileIndex = catalogue => {
  const byId = new Map();
  const profiles = (Array.isArray(catalogue) ? catalogue : []).filter(named);
  for (const profile of profiles)
    for (const alias of Array.isArray(profile.aliases) ? profile.aliases : [])
      if (text(alias) && !byId.has(alias)) byId.set(alias, profile);
  for (const profile of profiles) byId.set(profile.id, profile);
  return byId;
};

// Scent of the day: one catalogue scent per calendar day, chosen by
// hashing the date over the season-appropriate pool (sorted by id, so
// catalogue order cannot shift the pick). The same scent for everyone
// that day — a shared talking point, labelled as computed rather than
// dressed up as a chart position.
export function scentOfTheDay(catalogue = [], date = new Date()) {
  if (!Number.isFinite(date?.getTime?.())) return null;
  const season = seasonForDate(date);
  const dateKey = localDateKey(date);
  const usable = (Array.isArray(catalogue) ? catalogue : []).filter(named);
  if (!usable.length) return null;
  const pools = new Map();
  const poolFor = day => {
    const daySeason = seasonForDate(day);
    if (!pools.has(daySeason)) {
      const seasonal = usable.filter(profile =>
        Array.isArray(profile.seasons) && profile.seasons.includes(daySeason) && hasNotes(profile));
      pools.set(daySeason, { seasonal: seasonal.length > 0, pool: (seasonal.length ? seasonal : usable)
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id)) });
    }
    return pools.get(daySeason);
  };
  const rawPick = day => {
    const { pool } = poolFor(day);
    const at = hashKey(`sillage-scent-of-the-day:${localDateKey(day)}`) % pool.length;
    return { pool, at, profile: pool[at] };
  };
  // The hash alone repeats yesterday's scent about once a year in the
  // real catalogue (19-20 Sep 2027 both land on the same bottle),
  // which reads as a bug in a daily pick. Resolve the last fortnight
  // forwards: a day whose raw pick matches the day before steps to
  // the next scent in its pool. Still one deterministic pick for
  // everyone, and never the same scent two days running.
  let profile = null;
  let previousId = null;
  for (let back = 14; back >= 0; back -= 1) {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() - back);
    const { pool, at, profile: raw } = rawPick(day);
    profile = pool.length > 1 && raw.id === previousId ? pool[(at + 1) % pool.length] : raw;
    previousId = profile.id;
  }
  // One headline note per stage, so flat profiles (key notes only, in
  // the heart tier) and incomplete pyramids still show their notes, and
  // a note repeated across stages is named once.
  const seen = new Set();
  const headlineNotes = [];
  const tierList = value => (Array.isArray(value) ? value : []);
  for (const tier of [profile.topNotes, profile.middleNotes, profile.baseNotes]) {
    for (const raw of tierList(tier)) {
      const note = clean(raw, 40);
      if (!note || seen.has(noteKey(note))) continue;
      seen.add(noteKey(note));
      headlineNotes.push(note);
      break;
    }
  }
  if (headlineNotes.length < 3) {
    for (const raw of [...tierList(profile.topNotes), ...tierList(profile.middleNotes), ...tierList(profile.baseNotes)]) {
      const note = clean(raw, 40);
      if (!note || seen.has(noteKey(note))) continue;
      seen.add(noteKey(note));
      headlineNotes.push(note);
      if (headlineNotes.length === 3) break;
    }
  }
  return {
    profile,
    dateKey,
    season,
    headlineNotes,
    // The pool is season-tagged scents; 599 of 2,097 season tags are
    // estimated, so say so when this pick's own tag is one of them.
    reason: poolFor(date).seasonal
      ? `Computed from today's date and the ${season.toLowerCase()} scents in the catalogue — the same pick for everyone today, not a popularity ranking.${estimatedFields(profile).includes('seasons') ? ' Its season tag is estimated.' : ''}`
      : `Computed from today's date over the catalogue — no ${season.toLowerCase()} scent is listed, so the pick is not season-matched. The same pick for everyone today, not a popularity ranking.`,
  };
}

export function scentOfTheDayText(pick) {
  if (!pick) return '';
  const { profile } = pick;
  return [
    `Scent of the day — ${clean(profile.brand)} ${clean(profile.name)}`,
    pick.headlineNotes.length ? `Notes: ${pick.headlineNotes.join(', ')}` : '',
    'Picked by date from the Sillage catalogue. What is yours today?',
  ].filter(Boolean).join('\n');
}

// A scent profile is shareable as #scent=<id>, like a comparison.
// Parsing forgives a stale link: an unknown id resolves to null, and an
// old alias resolves to the profile's current id.
export const scentHash = id => `#scent=${id}`;
export function parseScentHash(hash, catalogue = []) {
  const match = /^#scent=([a-z0-9][a-z0-9-]*)$/i.exec(String(hash || ''));
  if (!match) return null;
  // Ids are lower-case, but a link retyped or shouted by another app
  // should still land on the scent it names.
  const wanted = match[1].toLowerCase();
  const profiles = Array.isArray(catalogue) ? catalogue : [];
  const found = profiles.find(f => f?.id === wanted)
    || profiles.find(f => Array.isArray(f?.aliases)
      && f.aliases.some(alias => String(alias).toLowerCase() === wanted));
  return found ? found.id : null;
}

// This or that: a head-to-head from scents the wearer has a stake in —
// owned, wishlisted, loved or liked. Their own tally, on this device;
// never presented as anyone else's opinion.
export function thisOrThatPool({ catalogue = [], collection = [], wishlist = [], verdicts = {} } = {}) {
  const byId = profileIndex(catalogue);
  const ids = new Set();
  for (const record of withoutDemoRecords(collection)) {
    if (record?.catalogueId && (!record.productType || record.productType === 'fragrance')) ids.add(record.catalogueId);
  }
  for (const item of Array.isArray(wishlist) ? wishlist : []) {
    if (item?.catalogueId) ids.add(item.catalogueId);
  }
  for (const [id, entry] of Object.entries(normaliseVerdicts(verdicts))) {
    if (entry.verdict === 'love' || entry.verdict === 'like') ids.add(id);
  }
  return [...new Map([...ids].map(id => byId.get(id)).filter(Boolean)
    .map(profile => [profile.id, profile])).values()]
    .sort((a, b) => a.id.localeCompare(b.id));
}

// Deterministic pair for a date and round: the same first pairing all
// day, then each "another pair" steps the round. Two different scents,
// never a scent against itself.
export function thisOrThatPair(pool = [], date = new Date(), round = 0) {
  const usable = [...new Map((Array.isArray(pool) ? pool : []).filter(named)
    .map(profile => [profile.id, profile])).values()];
  if (usable.length < 2) return null;
  const day = Number.isFinite(date?.getTime?.()) ? date : new Date();
  const seed = hashKey(`sillage-this-or-that:${localDateKey(day)}:${Math.max(0, Math.floor(round) || 0)}`);
  const first = seed % usable.length;
  let second = Math.floor(seed / usable.length) % (usable.length - 1);
  if (second >= first) second += 1;
  return [usable[first], usable[second]];
}

export const thisOrThatKey = 'sillage-this-or-that-v1';
export const emptyThisOrThat = () => ({ wins: {}, played: 0 });

export function normaliseThisOrThat(value) {
  const result = emptyThisOrThat();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  if (value.wins && typeof value.wins === 'object' && !Array.isArray(value.wins)) {
    for (const [id, count] of Object.entries(value.wins)) {
      if (!text(id) || id.length > 120 || ['__proto__', 'constructor', 'prototype'].includes(id)) continue;
      if (Number.isInteger(count) && count > 0 && count <= 100000) result.wins[id] = count;
      if (Object.keys(result.wins).length >= 2000) break;
    }
  }
  if (Number.isInteger(value.played) && value.played >= 0 && value.played <= 1000000) {
    result.played = value.played;
  }
  // Every win was a played round: a tally claiming fewer rounds than
  // wins is repaired up, never shown as five wins from two rounds.
  const totalWins = Object.values(result.wins).reduce((sum, count) => sum + count, 0);
  result.played = Math.min(1000000, Math.max(result.played, totalWins));
  return result;
}

export function recordThisOrThatVote(state, winnerId) {
  const next = normaliseThisOrThat(state);
  if (!text(winnerId) || winnerId.length > 120
    || ['__proto__', 'constructor', 'prototype'].includes(winnerId)) return next;
  next.wins[winnerId] = Math.min(100000, (next.wins[winnerId] || 0) + 1);
  next.played = Math.min(1000000, next.played + 1);
  return next;
}

// The wearer's own leaderboard from their votes — only scents still in
// the pool are named, so a removed bottle drops off quietly.
export function thisOrThatStandings(state, pool = [], limit = 5) {
  const { wins, played } = normaliseThisOrThat(state);
  const byId = new Map();
  for (const profile of (Array.isArray(pool) ? pool : []).filter(named)) {
    byId.set(profile.id, profile);
    for (const alias of Array.isArray(profile.aliases) ? profile.aliases : []) {
      if (!byId.has(alias)) byId.set(alias, profile);
    }
  }
  const merged = new Map();
  for (const [id, count] of Object.entries(wins)) {
    const profile = byId.get(id);
    if (!profile) continue;
    const row = merged.get(profile.id) || { profile, wins: 0 };
    row.wins += count;
    merged.set(profile.id, row);
  }
  const rows = [...merged.values()]
    .sort((a, b) => b.wins - a.wins || a.profile.name.localeCompare(b.profile.name))
    .slice(0, Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 5);
  return { played, rows };
}

// Exportable lists: plain Markdown or CSV the wearer can paste anywhere
// — a forum post, a note, a spreadsheet. Built only from their own
// records (demo bottles stripped), sorted for reading, with no ids,
// prices they typed in private notes, or journal text.
const byBrandName = (a, b) =>
  text(a.brand).localeCompare(text(b.brand)) || text(a.name).localeCompare(text(b.name));
const csvCell = value => {
  const cell = text(value);
  // A name typed or pasted as "=HYPERLINK(...)" must stay text when
  // the export opens in a spreadsheet, never become a formula.
  const safe = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function listExport({ catalogue = [], collection = [], wishlist = [], verdicts = {}, journal = null } = {}) {
  const byId = profileIndex(catalogue);
  const ratings = journal?.ratings && typeof journal.ratings === 'object' ? journal.ratings : {};
  const owned = withoutDemoRecords(collection)
    .filter(record => record && text(record.name) && (!record.productType || record.productType === 'fragrance'))
    .map(record => {
      const profile = byId.get(record.catalogueId);
      const rating = firstRating(ratings, [record.id, profile?.id,
        ...(Array.isArray(profile?.aliases) ? profile.aliases : []), record.catalogueId]);
      return {
        brand: clean(text(record.brand) ? record.brand : profile?.brand, 60),
        name: clean(record.name, 72),
        concentration: clean(text(record.concentration) ? record.concentration : profile?.concentration, 48),
        family: clean(familyLabel(profile?.family), 40),
        rating: rating || null,
      };
    })
    .sort(byBrandName);
  const wanted = (Array.isArray(wishlist) ? wishlist : [])
    .filter(item => item && text(item.name))
    .map(item => ({
      brand: clean(item.brand, 60),
      name: clean(item.name, 72),
      concentration: clean(item.concentration || byId.get(item.catalogueId)?.concentration, 48),
      priority: text(item.priority).toLowerCase() === 'top' ? 'Top priority' : 'Watching',
    }))
    .sort(byBrandName);
  const callByProfile = new Map();
  for (const [id, entry] of Object.entries(normaliseVerdicts(verdicts))) {
    const profile = byId.get(id);
    if (!profile) continue;
    // One scent, one line, under the current id's verdict.
    const kept = callByProfile.get(profile.id);
    if (kept && kept.canonical) continue;
    callByProfile.set(profile.id, {
      canonical: id === profile.id,
      brand: clean(profile.brand, 60),
      name: clean(profile.name, 72),
      concentration: clean(profile.concentration, 48),
      verdict: verdictLabels[entry.verdict],
    });
  }
  const calls = [...callByProfile.values()]
    .map(({ canonical, ...row }) => row)
    .sort(byBrandName);
  return { owned, wishlist: wanted, verdicts: calls };
}

// Out-of-range ratings render unrated, never crash or export "9/5".
const exportRating=r=>Number.isInteger(r.rating)&&r.rating>0&&r.rating<6;
export function listExportMarkdown(lists) {
  // A typed name is text in the export, never Markdown.
  const md = value => String(value ?? '').replace(/\s+/g, ' ').trim()
    .replace(/([\\`*_[\]<>])/g, '\\$1');
  const line = row => `- **${md(row.brand)} ${md(row.name)}**${row.concentration ? ` (${md(row.concentration)})` : ''}`;
  const sections = ['# My scents — from Sillage'];
  if (lists.owned.length) {
    sections.push(`## On my shelf (${lists.owned.length})`,
      ...lists.owned.map(row => `${line(row)}${row.family ? ` — ${md(row.family)}` : ''}${exportRating(row) ? ` — ${'★'.repeat(row.rating)}${'☆'.repeat(5 - row.rating)}` : ''}`));
  }
  if (lists.wishlist.length) {
    sections.push(`## Wishlist (${lists.wishlist.length})`,
      ...lists.wishlist.map(row => `${line(row)} — ${md(row.priority).toLowerCase()}`));
  }
  if (lists.verdicts.length) {
    sections.push(`## My verdicts (${lists.verdicts.length})`,
      ...lists.verdicts.map(row => `${line(row)} — ${md(row.verdict).toLowerCase()}`));
  }
  if (sections.length === 1) sections.push('Nothing here yet — add a bottle and this list writes itself.');
  return sections.join('\n');
}

export function listExportCsv(lists) {
  const rows = [['list', 'brand', 'name', 'concentration', 'detail']];
  for (const row of lists.owned) rows.push(['owned', row.brand, row.name, row.concentration, exportRating(row) ? `${row.rating}/5` : row.family]);
  for (const row of lists.wishlist) rows.push(['wishlist', row.brand, row.name, row.concentration, row.priority]);
  for (const row of lists.verdicts) rows.push(['verdict', row.brand, row.name, row.concentration || '', row.verdict]);
  return rows.map(row => row.map(csvCell).join(',')).join('\n');
}

// Verdict card: the wearer's own call on one scent, shareable as text
// or a drawn image. Their private verdict note never goes on the card:
// notes are reminders to self ("too sweet on skin"), not audience copy.
export function buildVerdictCard(profile, entry) {
  if (!named(profile) || !entry || !verdictLabels[entry.verdict]) return null;
  const seen = new Set(), notes = [];
  if (!profile.notesUnavailable) {
    const tierList = value => (Array.isArray(value) ? value : []);
    for (const raw of [...tierList(profile.topNotes), ...tierList(profile.middleNotes),
      ...tierList(profile.baseNotes)]) {
      const note = clean(raw, 40), key = noteKey(note);
      if (note && !seen.has(key)) { seen.add(key); notes.push(note); }
    }
  }
  return {
    brand: 'SILLAGE',
    eyebrow: 'MY VERDICT',
    verdict: verdictLabels[entry.verdict],
    name: clean(profile.name, 56),
    maker: clean(profile.brand, 56),
    concentration: clean(profile.concentration, 48),
    family: clean(familyLabel(profile.family), 40),
    notes: notes.slice(0, 5),
    footer: 'My call, made on my device with Sillage.',
  };
}

export function verdictCardText(card) {
  if (!card) return '';
  return [
    `${card.maker} ${card.name} — ${card.verdict.toLowerCase()}.`,
    card.notes.length ? `Notes: ${card.notes.join(', ')}` : '',
    'My verdict, from Sillage. What is yours?',
  ].filter(Boolean).join('\n');
}

export const verdictCardSize = { width: 1080, height: 1350 };
export const verdictCardFileName = 'sillage-verdict-card.png';

// Same canvas contract and palette as the taste card: near-black
// green, gold and cream, with long names and note lists wrapped to
// the card instead of running off its edge. Tests drive it with a
// recording fake; the app passes a real canvas.
export function drawVerdictCard(ctx, card) {
  const { width, height } = verdictCardSize;
  const ink = '#f4f1e8', muted = '#b3bda6', accent = '#d9b45c', forest = '#1d5c3d';
  const left = 84, right = width - 84;
  const wrapped = (value, y, lineHeight) => {
    const words = String(value).split(' ');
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
  };
  ctx.fillStyle = '#0a0f0c';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = forest;
  ctx.beginPath();
  ctx.arc(width - 120, height - 160, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a0f0c';
  ctx.beginPath();
  ctx.arc(width - 120, height - 160, 210, 0, Math.PI * 2);
  ctx.fill();

  let y = 140;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText(card.brand, left, y);
  y += 64;
  ctx.fillStyle = muted;
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(card.eyebrow, left, y);
  y += 150;
  ctx.fillStyle = ink;
  ctx.font = '700 96px Georgia, serif';
  y = wrapped(card.verdict, y, 108);
  y += 8;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + 120, y);
  ctx.stroke();
  y += 110;
  ctx.fillStyle = muted;
  ctx.font = '600 32px system-ui, sans-serif';
  y = wrapped(card.maker.toUpperCase(), y, 42);
  y += 42;
  ctx.fillStyle = ink;
  ctx.font = '700 72px Georgia, serif';
  y = wrapped(card.name, y, 84);
  const detail = [card.concentration, card.family].filter(Boolean).join(' · ');
  if (detail) {
    y += 16;
    ctx.fillStyle = muted;
    ctx.font = '400 32px system-ui, sans-serif';
    y = wrapped(detail, y, 42);
  }
  if (card.notes.length) {
    y += 68;
    ctx.fillStyle = muted;
    ctx.font = '700 28px system-ui, sans-serif';
    ctx.fillText('NOTES', left, y);
    y += 56;
    ctx.fillStyle = ink;
    ctx.font = '400 36px system-ui, sans-serif';
    wrapped(card.notes.join(' · '), y, 48);
  }
  ctx.fillStyle = muted;
  ctx.font = '400 30px system-ui, sans-serif';
  ctx.fillText(card.footer, left, height - 84);
  return { width, height };
}
