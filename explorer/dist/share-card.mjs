// Share card: a taste-profile summary the wearer can save or send as an
// image. The model is pure and deterministic — built on device from the
// collection, journal and wishlist the wearer already sees, with demo
// wardrobe records stripped first. It carries no account details, record
// ids, dates, places or journal notes: only scent names, brands and counts.
// Nothing is uploaded; the PNG is drawn locally and handed to the browser's
// share sheet or a plain download, at the wearer's tap.
import { tasteProfile } from './discovery.mjs';
import { wearInsights } from './insights.mjs';
import { withoutDemoJournal, withoutDemoRecords } from './demo-wardrobe.mjs';

export const shareCardSize = { width: 1080, height: 1350 };
export const shareCardFileName = 'sillage-taste-card.png';

const clean = (value, limit = 60) => {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
};
const familyLabel = label => (label === 'Oriental' ? 'Amber' : label);
const percent = share => `${Math.round((Number.isFinite(share) ? share : 0) * 100)}%`;

export function buildShareCard({ catalogue = [], collection = [], journal = null, wishlist = [] } = {}) {
  const records = withoutDemoRecords(collection)
    .filter(record => record && (!record.productType || record.productType === 'fragrance'));
  const realJournal = withoutDemoJournal(journal) || { ratings: {}, entries: [] };
  const taste = tasteProfile({ catalogue, collection: records, journal: realJournal, wishlist });
  const insights = wearInsights(realJournal, records, { windowDays: null });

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
      detail: [clean(worn.brand), `${worn.count} ${worn.count === 1 ? 'wear' : 'wears'}`].filter(Boolean).join(' · '),
    })).filter(row => row.label),
    footer: 'Made on my device with Sillage — my wardrobe, not a forum.',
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

// Draws the card onto any canvas-like 2D context. Kept separate from the
// model so tests can drive it with a recording fake; the app passes a real
// canvas sized to shareCardSize.
export function drawShareCard(ctx, card) {
  const { width, height } = shareCardSize;
  const ink = '#f4f1e8', muted = '#a9b2c3', accent = '#c8f169', cobalt = '#3556e8';
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = cobalt;
  ctx.beginPath();
  ctx.arc(width - 120, 150, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#070a12';
  ctx.beginPath();
  ctx.arc(width - 120, 150, 210, 0, Math.PI * 2);
  ctx.fill();

  const left = 84, right = width - 84;
  let y = 140;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText(card.brand, left, y);
  y += 92;
  ctx.fillStyle = ink;
  ctx.font = '700 76px Georgia, serif';
  ctx.fillText(card.title, left, y);
  y += 66;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + 120, y);
  ctx.stroke();

  y += 110;
  const column = (right - left) / card.stats.length;
  card.stats.forEach((stat, index) => {
    const x = left + index * column;
    ctx.fillStyle = ink;
    ctx.font = '700 72px system-ui, sans-serif';
    ctx.fillText(stat.value, x, y);
    ctx.fillStyle = muted;
    ctx.font = '400 30px system-ui, sans-serif';
    ctx.fillText(stat.label, x, y + 46);
  });
  y += 140;

  const section = (heading, rows) => {
    if (!rows.length) return;
    ctx.fillStyle = muted;
    ctx.font = '700 28px system-ui, sans-serif';
    ctx.fillText(heading.toUpperCase(), left, y);
    y += 58;
    for (const row of rows) {
      ctx.fillStyle = ink;
      ctx.font = '600 40px system-ui, sans-serif';
      ctx.fillText(row.label, left, y);
      ctx.fillStyle = accent;
      ctx.font = '600 34px system-ui, sans-serif';
      const detailWidth = ctx.measureText(row.detail).width;
      ctx.fillText(row.detail, right - detailWidth, y);
      y += 56;
    }
    y += 44;
  };
  section('Notes I reach for', card.topNotes);
  section('Families', card.topFamilies);
  section('Seasons', card.topSeasons);
  section('Most worn', card.topWorn);

  ctx.fillStyle = muted;
  ctx.font = '400 30px system-ui, sans-serif';
  ctx.fillText(card.footer, left, height - 84);
  return { width, height };
}
