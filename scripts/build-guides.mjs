// Static fragrance guides, counted from the catalogue.
//
// Sillage is a single-page app, so search engines and link previews only
// ever see one URL. These guides give the catalogue crawlable pages — one
// per well-covered note, brand, family and season — without inventing
// editorial copy: every figure on a page is counted from
// explorer/dist/catalogue-all.json at build time, and the methodology box
// on each page says so. Counts describe what the catalogue sources cover,
// never sales, popularity or quality, and season tags are labelled as
// wearing guidance (estimated where the source did not carry them).
//
// Pages are generated into explorer/dist/guides/ and tracked, like the
// catalogue files themselves, so the shipped site is exactly what the
// tests read. Re-run after a catalogue refresh: `npm run guides`.
// The guide test fails if the committed pages drift from this generator.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE = 'https://t3hj.github.io/Sillage/';

// Minimum catalogue coverage for a guide. Below these counts a page would
// be a stub with breakdown tables too small to mean anything, so thinner
// notes, brands and families stay in the app's Explore view only. At the
// current 2,096-fragrance catalogue these give 87 note guides, 43 brand
// guides and 11 family guides (Fresh, Chypre and Fougère fall short),
// plus the four seasons.
export const THRESHOLDS = { notes: 40, brands: 15, families: 9 };
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
// Fragrances listed per guide. Larger sets show an evenly spaced A–Z
// sample (labelled as such) so no page ships hundreds of rows; the full
// set is one search away in the app.
export const SAMPLE_LIMIT = 72;

const KIND_LABEL = { notes: 'Notes', brands: 'Brands', families: 'Families', seasons: 'Seasons' };

export function slugify(value) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const esc = value =>
  String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const fmt = value => value.toLocaleString('en-GB');
const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const pctText = (part, whole) => `${pct(part, whole).toFixed(1).replace(/\.0$/, '')}%`;
const ordinal = n => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `${fmt(n)}${suffix}`;
};
const notesOf = entry => [...new Set([...(entry.topNotes || []), ...(entry.middleNotes || []), ...(entry.baseNotes || [])])];
const byCountThenName = (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en-GB');

function countBy(entries, valuesOf) {
  const counts = new Map();
  for (const entry of entries) {
    for (const value of new Set(valuesOf(entry))) {
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    }
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort(byCountThenName);
}

const distinct = (entries, valuesOf) => new Set(entries.flatMap(valuesOf)).size;

// Group the catalogue into guide subjects. Rank is competition ranking
// (1 + how many subjects are strictly larger), so tied counts share a rank
// and "the 3rd most common note" stays true.
export function collectGuides(fragrances) {
  const group = (valuesOf, minimum) => {
    const buckets = new Map();
    for (const entry of fragrances) {
      for (const value of new Set(valuesOf(entry))) {
        if (!value) continue;
        if (!buckets.has(value)) buckets.set(value, []);
        buckets.get(value).push(entry);
      }
    }
    const subjects = [...buckets]
      .map(([name, entries]) => ({ name, slug: slugify(name), entries, count: entries.length }))
      .filter(subject => subject.count >= minimum)
      .sort(byCountThenName);
    const seenSlugs = new Map();
    for (const subject of subjects) {
      if (!subject.slug) throw new Error(`Guide subject "${subject.name}" has no usable slug`);
      if (seenSlugs.has(subject.slug)) {
        throw new Error(`Guide slug "${subject.slug}" collides: "${seenSlugs.get(subject.slug)}" and "${subject.name}"`);
      }
      seenSlugs.set(subject.slug, subject.name);
      subject.rank = 1 + subjects.filter(other => other.count > subject.count).length;
    }
    return subjects;
  };
  const seasons = group(entry => entry.seasons || [], 1)
    .filter(subject => SEASONS.includes(subject.name))
    .sort((a, b) => SEASONS.indexOf(a.name) - SEASONS.indexOf(b.name));
  return {
    notes: group(notesOf, THRESHOLDS.notes),
    brands: group(entry => [entry.brand], THRESHOLDS.brands),
    families: group(entry => [entry.family], THRESHOLDS.families),
    seasons,
  };
}

// A–Z by brand, then name; evenly spaced picks across that order so a
// sample covers the whole alphabet instead of only the first brands.
export function sampleEntries(entries, limit = SAMPLE_LIMIT) {
  const sorted = [...entries].sort(
    (a, b) =>
      a.brand.localeCompare(b.brand, 'en-GB') ||
      a.name.localeCompare(b.name, 'en-GB') ||
      String(a.concentration || '').localeCompare(String(b.concentration || ''), 'en-GB'),
  );
  if (sorted.length <= limit) return sorted;
  const picked = [];
  const used = new Set();
  for (let i = 0; i < limit; i += 1) {
    const index = Math.round((i * (sorted.length - 1)) / (limit - 1));
    if (!used.has(index)) {
      used.add(index);
      picked.push(sorted[index]);
    }
  }
  return picked;
}

const guidePath = (kind, slug) => `guides/${kind}/${slug}.html`;
const hubPath = kind => (kind ? `guides/${kind}/index.html` : 'guides/index.html');
const canonicalOf = path => SITE + path.replace(/index\.html$/, '');

// Relative link between two shipped paths, so pages work from any mount
// point (GitHub Pages project path, local server, file preview).
function href(fromPath, toPath) {
  const fromDir = fromPath.split('/').slice(0, -1);
  const toParts = toPath.split('/');
  let shared = 0;
  while (shared < fromDir.length && shared < toParts.length - 1 && fromDir[shared] === toParts[shared]) shared += 1;
  const ups = fromDir.length - shared;
  const rest = toParts.slice(shared).join('/').replace(/index\.html$/, '');
  return '../'.repeat(ups) + rest || './';
}

const CSS = `:root{color-scheme:dark;--bg:#070a12;--paper:#101725;--ink:#f2f5ff;--muted:#a6b2ca;--line:#2a3851;--lime:#d0ff27;--cobalt:#2455ee}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 95% 0,#16378622,transparent 42rem),var(--bg);color:var(--ink);font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:#bdcef1;text-underline-offset:3px}a:hover{color:var(--lime)}a:focus-visible{outline:2px solid var(--lime);outline-offset:3px}
.wrap{max-width:960px;margin:auto;padding:28px 20px 56px}
.brand{font:26px Georgia,"Times New Roman",serif;color:var(--ink);text-decoration:none}.brand small{display:block;font:8px/1.6 -apple-system,sans-serif;letter-spacing:2px;color:var(--muted)}
.crumbs{font-size:12px;color:var(--muted);margin:22px 0 8px}.crumbs a{color:var(--muted)}
.eyebrow{font-size:10px;font-weight:600;letter-spacing:2.1px;color:var(--lime);margin:0 0 10px}
h1{font:44px/1.08 Georgia,"Times New Roman",serif;font-weight:400;letter-spacing:-.5px;margin:0 0 14px}
h2{font:27px/1.15 Georgia,"Times New Roman",serif;font-weight:400;margin:38px 0 12px}
.lead{font-size:16px;color:#d7deef;max-width:44rem;margin:0 0 8px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:24px 0 4px}
.stat{background:var(--paper);border:1px solid var(--line);border-radius:4px;padding:14px 16px}
.stat b{display:block;font:26px/1.1 Georgia,serif;font-weight:400}.stat span{font-size:11px;color:var(--muted);letter-spacing:.4px}
table{border-collapse:collapse;width:100%;margin:6px 0 4px}
th,td{text-align:left;padding:8px 10px 8px 0;border-bottom:1px solid var(--line);font-size:13.5px;vertical-align:top}
th{font-size:11px;letter-spacing:1px;text-transform:uppercase;color:var(--muted);font-weight:600}
td.num,th.num{text-align:right;padding-right:0;white-space:nowrap}
.bar{display:block;height:4px;background:var(--line);border-radius:2px;margin-top:5px;min-width:60px}
.bar i{display:block;height:100%;background:var(--lime);border-radius:2px}
.note{font-size:12.5px;color:var(--muted)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 40px}
.scents{list-style:none;margin:10px 0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:0 40px}
.scents li{padding:9px 0;border-bottom:1px solid var(--line);font-size:13.5px}
.scents b{font-weight:600}.scents span{display:block;color:var(--muted);font-size:12px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;padding:0;list-style:none}
.chips a{display:inline-block;border:1px solid var(--line);background:var(--paper);border-radius:999px;padding:6px 13px;font-size:12.5px;text-decoration:none;color:var(--ink)}
.chips a:hover{border-color:var(--lime);color:var(--lime)}
.cta{display:inline-block;background:var(--cobalt);color:#fff;text-decoration:none;padding:12px 20px;border-radius:3px;font-size:13px;margin:14px 0 4px}
.cta:hover{background:#3768ff;color:#fff}
.method{background:var(--paper);border:1px solid var(--line);border-radius:4px;padding:18px 20px;margin-top:40px}
.method h2{margin-top:0;font-size:21px}.method p{font-size:13px;color:var(--muted);margin:0 0 8px}
footer{border-top:1px solid var(--line);margin-top:44px;padding-top:18px;font-size:12px;color:var(--muted);display:flex;gap:22px;flex-wrap:wrap}
footer a{color:var(--muted)}
@media(max-width:640px){h1{font-size:34px}.cols,.scents{grid-template-columns:1fr}}`;

function pageShell({ path, title, description, heading, eyebrow, crumbs, body, itemList }) {
  const canonical = canonicalOf(path);
  const root = href(path, 'index.html');
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url: canonical,
      isPartOf: { '@type': 'WebSite', name: 'Sillage', url: SITE },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.label,
        item: canonicalOf(crumb.path),
      })),
    },
    ...(itemList
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: heading,
            numberOfItems: itemList.length,
            itemListElement: itemList.map((name, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name,
            })),
          },
        ]
      : []),
  ];
  return `<!doctype html>
<html lang="en-GB" data-sillage-app>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${canonical}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sillage">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE}app-icon-512.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="512">
<meta property="og:image:height" content="512">
<meta property="og:image:alt" content="Sillage app icon: a lime scent-drop outline on midnight blue">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}app-icon-512.png">
<meta name="twitter:image:alt" content="Sillage app icon: a lime scent-drop outline on midnight blue">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<meta name="theme-color" content="#070a12">
<title>${esc(title)}</title>
<link rel="icon" href="${href(path, 'icon.svg')}" type="image/svg+xml">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header><a class="brand" href="${root}">Sillage<small>THE FRAGRANCE EXPLORER</small></a></header>
<nav class="crumbs" aria-label="Breadcrumb">${crumbs
    .map((crumb, index) =>
      index === crumbs.length - 1
        ? `<span aria-current="page">${esc(crumb.label)}</span>`
        : `<a href="${href(path, crumb.path)}">${esc(crumb.label)}</a>`,
    )
    .join(' / ')}</nav>
<main>
<p class="eyebrow">${esc(eyebrow)}</p>
<h1>${esc(heading)}</h1>
${body}
</main>
<footer><span>Sillage — a little discovery, a lasting impression.</span><a href="${root}">Open the app</a><a href="${href(path, hubPath())}">Fragrance guides</a><a href="${href(path, 'data-notice.html')}">Data credits</a><a href="${href(path, 'privacy.html')}">Privacy</a></footer>
</div>
</body>
</html>
`;
}

function statCards(cards) {
  return `<div class="stats">${cards
    .map(([value, label]) => `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`)
    .join('')}</div>`;
}

// One breakdown table. Rows may link to their own guide; the bar shows the
// row's share of this guide's fragrances. `overall` adds the catalogue-wide
// share so over- and under-representation is visible at a glance.
function breakdown({ title, rows, total, overall, limit = 12, linkFor, note }) {
  const shown = rows.slice(0, limit);
  const body = shown
    .map(row => {
      const target = linkFor ? linkFor(row.name) : null;
      const label = target ? `<a href="${target}">${esc(row.name)}</a>` : esc(row.name);
      const overallCell = overall
        ? `<td class="num">${pctText(overall.get(row.name) || 0, overall.total)}</td>`
        : '';
      return `<tr><td>${label}<span class="bar" aria-hidden="true"><i style="width:${pct(row.count, total)}%"></i></span></td><td class="num">${fmt(row.count)}</td><td class="num">${pctText(row.count, total)}</td>${overallCell}</tr>`;
    })
    .join('');
  const truncated =
    rows.length > shown.length ? `<p class="note">Top ${shown.length} of ${fmt(rows.length)} shown.</p>` : '';
  return `<section><h2>${esc(title)}</h2><table><thead><tr><th scope="col">Name</th><th scope="col" class="num">Scents</th><th scope="col" class="num">Share here</th>${
    overall ? '<th scope="col" class="num">Share overall</th>' : ''
  }</tr></thead><tbody>${body}</tbody></table>${truncated}${note ? `<p class="note">${note}</p>` : ''}</section>`;
}

function overallCounts(fragrances, valuesOf) {
  const map = new Map(countBy(fragrances, valuesOf).map(row => [row.name, row.count]));
  map.total = fragrances.length;
  return map;
}

function relatedChips(path, links) {
  const seen = new Set();
  const unique = links.filter(link => link && !seen.has(link.path) && seen.add(link.path)).slice(0, 14);
  if (!unique.length) return '';
  return `<section><h2>Keep exploring</h2><ul class="chips">${unique
    .map(link => `<li><a href="${href(path, link.path)}">${esc(link.label)}</a></li>`)
    .join('')}</ul></section>`;
}

function scentList({ path, subject, kind }) {
  const sample = sampleEntries(subject.entries);
  const sampled = sample.length < subject.count;
  const detail = entry => {
    const parts = [];
    if (kind !== 'brands') parts.push(entry.brand);
    if (kind === 'notes') {
      const tiers = [
        ['Top', entry.topNotes],
        ['Heart', entry.middleNotes],
        ['Base', entry.baseNotes],
      ]
        .filter(([, notes]) => (notes || []).includes(subject.name))
        .map(([tier]) => tier);
      if (tiers.length) parts.push(`${subject.name} in the ${tiers.join(' and ').toLowerCase()}`);
    }
    if (kind !== 'families') parts.push(entry.family);
    if (kind === 'families' && entry.subfamily && entry.subfamily !== entry.family) parts.push(entry.subfamily);
    if (entry.concentration) parts.push(entry.concentration);
    if (entry.seasons?.length) parts.push(entry.seasons.join(', '));
    return parts.filter(Boolean).join(' · ');
  };
  const intro = sampled
    ? `An evenly spaced A–Z sample of ${sample.length} from the ${fmt(subject.count)} listed. Search “${esc(subject.name)}” in Explore for the full set, with note pyramids and filters.`
    : `All ${fmt(subject.count)} listed, A–Z by brand. Open Explore to see note pyramids, compare scents and save the ones you want to try.`;
  return {
    names: sample.map(entry => `${entry.brand} ${entry.name}`),
    html: `<section><h2>${sampled ? 'A sample of the scents' : 'The scents'}</h2><p class="note">${intro}</p><ul class="scents">${sample
      .map(entry => `<li><b>${esc(entry.name)}</b><span>${esc(detail(entry))}</span></li>`)
      .join('')}</ul><a class="cta" href="${href(path, 'index.html')}#explore">Explore the full catalogue ↗</a></section>`,
  };
}

function methodBox({ path, total, version, subject }) {
  const estimatedSeasons = subject
    ? subject.entries.filter(entry => (entry.estimated || []).includes('seasons')).length
    : null;
  const seasonLine =
    estimatedSeasons === null
      ? 'Season tags are wearing guidance, estimated from notes and family where a source did not carry them.'
      : `Season tags are wearing guidance; for ${fmt(estimatedSeasons)} of the ${fmt(subject.count)} profiles here they were estimated from the notes and family where the source did not carry them.`;
  return `<section class="method"><h2>How this page was made</h2><p>Every figure here is counted from the ${fmt(total)}-fragrance Sillage catalogue (version ${esc(version)}) when the site is built — nothing is hand-written per scent. Counts describe what the catalogue sources cover, not sales, popularity or quality, so a brand with more listed scents is not a bigger or better house.</p><p>${seasonLine} Unknown fields are left unspecified rather than guessed. Sources and licences are credited in the <a href="${href(path, 'data-notice.html')}">data notice</a>.</p></section>`;
}

export function buildGuidePages(catalogue) {
  const fragrances = catalogue.fragrances;
  const total = fragrances.length;
  const guides = collectGuides(fragrances);
  const lookup = {};
  for (const kind of Object.keys(guides)) {
    lookup[kind] = new Map(guides[kind].map(subject => [subject.name, subject]));
  }
  const linkTo = (fromPath, kind, name) => {
    const subject = lookup[kind].get(name);
    return subject ? href(fromPath, guidePath(kind, subject.slug)) : null;
  };
  const chip = (kind, name, label) => {
    const subject = lookup[kind].get(name);
    return subject ? { path: guidePath(kind, subject.slug), label: label || `${name} ${kind === 'seasons' ? 'fragrances' : kind.slice(0, -1)} guide` } : null;
  };
  const overallNotes = overallCounts(fragrances, notesOf);
  const overallFamilies = overallCounts(fragrances, entry => [entry.family]);
  const pages = new Map();
  const addPage = (path, html) => {
    if (pages.has(path)) throw new Error(`Duplicate guide page ${path}`);
    pages.set(path, html);
  };

  const subjectPage = (kind, subject) => {
    const path = guidePath(kind, subject.slug);
    const entries = subject.entries;
    const families = countBy(entries, entry => [entry.family]);
    const brands = countBy(entries, entry => [entry.brand]);
    const notes = countBy(entries, notesOf).filter(row => !(kind === 'notes' && row.name === subject.name));
    const seasons = countBy(entries, entry => entry.seasons || []).sort(
      (a, b) => SEASONS.indexOf(a.name) - SEASONS.indexOf(b.name),
    );
    const concentrations = countBy(entries, entry => [entry.concentration || 'Not listed']);
    const brandCount = distinct(entries, entry => [entry.brand]);
    const familyCount = distinct(entries, entry => [entry.family]);
    const noteCount = distinct(entries, notesOf);
    const share = pctText(subject.count, total);
    const topFamily = families[0];
    const topNote = notes[0];

    let lead;
    let cards;
    let sections = '';
    if (kind === 'notes') {
      const tiers = [
        ['Top notes', entries.filter(entry => (entry.topNotes || []).includes(subject.name)).length],
        ['Heart notes', entries.filter(entry => (entry.middleNotes || []).includes(subject.name)).length],
        ['Base notes', entries.filter(entry => (entry.baseNotes || []).includes(subject.name)).length],
      ].map(([name, count]) => ({ name, count }));
      const mainTier = [...tiers].sort(byCountThenName)[0];
      const tierWord = mainTier.name.replace(' notes', '').toLowerCase();
      lead = `${subject.name} appears in ${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) in the Sillage catalogue, making it the ${ordinal(subject.rank)} most common note recorded. It sits most often in the ${tierWord} — ${fmt(mainTier.count)} of those scents list it there — and the family it turns up in most is ${topFamily.name} (${fmt(topFamily.count)} scents).`;
      cards = [
        [fmt(subject.count), 'fragrances list this note'],
        [share, 'of the catalogue'],
        [ordinal(subject.rank), 'most common note'],
        [fmt(brandCount), 'brands use it'],
        [fmt(familyCount), 'scent families'],
      ];
      sections += `<div class="cols">${breakdown({
        title: 'Where it sits in the pyramid',
        rows: tiers,
        total: subject.count,
        note: 'A scent can list the same note in more than one tier, so the shares can add up to more than 100%.',
      })}${breakdown({
        title: 'Families it appears in',
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: name => linkTo(path, 'families', name),
      })}</div>`;
      sections += breakdown({
        title: `Notes it is paired with most`,
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: name => linkTo(path, 'notes', name),
        note: `“Share overall” is how common the paired note is across the whole catalogue, so a higher share here means the pairing is characteristic of ${esc(subject.name)} scents rather than just common everywhere.`,
      });
    } else if (kind === 'brands') {
      const listed = entries.filter(entry => entry.concentration).length;
      lead = `Sillage lists ${fmt(subject.count)} ${subject.name} fragrances — ${share} of the catalogue. That count reflects what the catalogue sources cover, not the size of the house's range. The listed scents span ${fmt(familyCount)} ${familyCount === 1 ? 'family' : 'families'}, most often ${topFamily.name} (${fmt(topFamily.count)} scents), and between them they use ${fmt(noteCount)} different notes; ${topNote.name} is the most common, in ${fmt(topNote.count)} of them.`;
      cards = [
        [fmt(subject.count), 'fragrances listed'],
        [share, 'of the catalogue'],
        [fmt(familyCount), 'scent families'],
        [fmt(noteCount), 'different notes used'],
        [pctText(listed, subject.count), 'with a concentration listed'],
      ];
      sections += `<div class="cols">${breakdown({
        title: 'Families',
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: name => linkTo(path, 'families', name),
      })}${breakdown({ title: 'Concentrations', rows: concentrations, total: subject.count })}</div>`;
      sections += breakdown({
        title: 'Notes used most',
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: name => linkTo(path, 'notes', name),
      });
    } else if (kind === 'families') {
      lead = `${fmt(subject.count)} fragrances (${share} of the catalogue) are classified as ${subject.name}, the ${ordinal(subject.rank)} largest family Sillage records. They come from ${fmt(brandCount)} brands — ${brands[0].name} contributes the most listed scents (${fmt(brands[0].count)}) — and between them they use ${fmt(noteCount)} different notes, led by ${topNote.name} in ${fmt(topNote.count)} of them.`;
      cards = [
        [fmt(subject.count), 'fragrances in this family'],
        [share, 'of the catalogue'],
        [ordinal(subject.rank), 'largest family'],
        [fmt(brandCount), 'brands represented'],
        [fmt(noteCount), 'different notes used'],
      ];
      sections += breakdown({
        title: 'Notes used most',
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: name => linkTo(path, 'notes', name),
      });
      sections += `<div class="cols">${breakdown({
        title: 'Brands with the most listed scents',
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: name => linkTo(path, 'brands', name),
      })}${breakdown({ title: 'Concentrations', rows: concentrations, total: subject.count })}</div>`;
    } else {
      const tagCounts = [1, 2, 3, 4]
        .map(n => ({
          name: `Tagged for ${n} season${n === 1 ? '' : 's'}`,
          count: entries.filter(entry => (entry.seasons || []).length === n).length,
        }))
        .filter(row => row.count > 0);
      const allFour = entries.filter(entry => (entry.seasons || []).length === 4).length;
      const onlyThis = entries.filter(entry => (entry.seasons || []).length === 1).length;
      const article = /^[aeiou]/i.test(subject.name) ? 'an' : 'a';
      const overlap =
        onlyThis === 0
          ? `no scent here is tagged for ${subject.name.toLowerCase()} alone, and ${fmt(allFour)} of these are tagged for all four seasons`
          : `only ${fmt(onlyThis)} are tagged for ${subject.name.toLowerCase()} alone, while ${fmt(allFour)} are tagged for all four seasons`;
      lead = `${fmt(subject.count)} of the ${fmt(total)} fragrances (${share}) carry ${article} ${subject.name.toLowerCase()} tag. Season tags overlap by design: ${overlap}, so treat this page as a starting point for ${subject.name.toLowerCase()} wearing rather than a shortlist. Within it, ${topFamily.name} is the largest family (${fmt(topFamily.count)} scents) and ${topNote.name} the most common note (${fmt(topNote.count)}).`;
      cards = [
        [fmt(subject.count), `fragrances tagged ${subject.name.toLowerCase()}`],
        [share, 'of the catalogue'],
        [fmt(brandCount), 'brands represented'],
        [fmt(familyCount), 'scent families'],
        [fmt(allFour), 'also tagged for every other season'],
      ];
      sections += `<div class="cols">${breakdown({
        title: 'How the season tags overlap',
        rows: tagCounts,
        total: subject.count,
        note: 'The overlap is the wearing guidance working as intended, not a data error.',
      })}${breakdown({
        title: 'Also tagged for',
        rows: seasons.filter(row => row.name !== subject.name),
        total: subject.count,
        linkFor: name => linkTo(path, 'seasons', name),
      })}</div>`;
      sections += breakdown({
        title: 'Families, against the whole catalogue',
        rows: families,
        total: subject.count,
        overall: overallFamilies,
        linkFor: name => linkTo(path, 'families', name),
        note: `Where “share here” runs ahead of “share overall”, that family is over-represented among ${esc(subject.name.toLowerCase())}-tagged scents.`,
      });
      sections += breakdown({
        title: 'Notes used most',
        rows: notes,
        total: subject.count,
        overall: overallNotes,
        linkFor: name => linkTo(path, 'notes', name),
      });
    }

    if (kind !== 'seasons') {
      sections += breakdown({
        title: 'Season tags',
        rows: seasons,
        total: subject.count,
        linkFor: name => linkTo(path, 'seasons', name),
        note: 'Season tags overlap — most profiles carry two or three — and are wearing guidance, not a rule.',
      });
    }
    if (kind === 'notes') {
      sections += breakdown({
        title: 'Brands that use it most',
        rows: brands,
        total: subject.count,
        limit: 10,
        linkFor: name => linkTo(path, 'brands', name),
      });
    }

    const list = scentList({ path, subject, kind });
    const related = [
      ...notes.slice(0, 6).map(row => chip('notes', row.name)),
      ...families.slice(0, 3).map(row => chip('families', row.name)),
      ...brands.slice(0, 3).map(row => chip('brands', row.name)),
      ...seasons.slice(0, 2).map(row => chip('seasons', row.name)),
      { path: hubPath(kind), label: `All ${KIND_LABEL[kind].toLowerCase()} guides` },
    ].filter(link => link && link.path !== path);

    const heading =
      kind === 'brands' ? `${subject.name} fragrances` : `${subject.name} fragrances`;
    const title =
      kind === 'seasons'
        ? `${subject.name} fragrances (${fmt(subject.count)} tagged) | Sillage`
        : `${subject.name} fragrances (${fmt(subject.count)} in the catalogue) | Sillage`;
    const description =
      kind === 'notes'
        ? `${fmt(subject.count)} fragrances list ${subject.name} in the Sillage catalogue (${share}). Where it sits in the pyramid, the notes it pairs with, and the brands and families that use it most.`
        : kind === 'brands'
          ? `The ${fmt(subject.count)} ${subject.name} fragrances in the Sillage catalogue: families, concentrations, most-used notes and season tags, counted from the catalogue itself.`
          : kind === 'families'
            ? `${fmt(subject.count)} ${subject.name} fragrances in the Sillage catalogue (${share}): most-used notes, brands with the most listed scents, concentrations and season tags.`
            : `${fmt(subject.count)} fragrances carry ${/^[aeiou]/i.test(subject.name) ? 'an' : 'a'} ${subject.name.toLowerCase()} tag in Sillage. How the tags overlap, and the families and notes that run ahead of the catalogue average.`;

    addPage(
      path,
      pageShell({
        path,
        title,
        description,
        heading,
        eyebrow: `SILLAGE GUIDES / ${KIND_LABEL[kind].toUpperCase()}`,
        crumbs: [
          { label: 'Sillage', path: 'index.html' },
          { label: 'Guides', path: hubPath() },
          { label: KIND_LABEL[kind], path: hubPath(kind) },
          { label: subject.name, path },
        ],
        body: `<p class="lead">${esc(lead)}</p>${statCards(cards)}${sections}${list.html}${relatedChips(path, related)}${methodBox({ path, total, version: catalogue.version, subject })}`,
        itemList: list.names,
      }),
    );
  };

  for (const kind of Object.keys(guides)) {
    for (const subject of guides[kind]) subjectPage(kind, subject);
  }

  // Hub pages: every guide in a kind, counted, so the whole set is
  // reachable by internal links alone.
  const hubIntro = {
    notes: `Notes listed by at least ${THRESHOLDS.notes} fragrances get a guide. Each one counts where the note sits in the pyramid, what it is paired with, and which brands and families use it most.`,
    brands: `Brands with at least ${THRESHOLDS.brands} listed fragrances get a guide. Counts describe catalogue coverage, not the size of a house's range.`,
    families: `Families with at least ${THRESHOLDS.families} listed fragrances get a guide; thinner families stay in Explore rather than becoming stub pages.`,
    seasons: 'Season tags overlap — every profile carries at least two — so these guides explain the overlap and show which families and notes run ahead of the catalogue average.',
  };
  for (const kind of Object.keys(guides)) {
    const path = hubPath(kind);
    const subjects = guides[kind];
    const rows = subjects.map(subject => {
      const entries = subject.entries;
      const highlight =
        kind === 'notes'
          ? countBy(entries, entry => [entry.family])[0]
          : countBy(entries, notesOf).filter(row => row.name !== subject.name)[0];
      return `<tr><td><a href="${href(path, guidePath(kind, subject.slug))}">${esc(subject.name)}</a></td><td class="num">${fmt(subject.count)}</td><td class="num">${pctText(subject.count, total)}</td><td>${esc(highlight.name)} (${fmt(highlight.count)})</td></tr>`;
    });
    const title = `Fragrance ${kind} guides | Sillage`;
    const description = `${subjects.length} ${kind} guides counted from the ${fmt(total)}-fragrance Sillage catalogue, each with breakdowns computed from the catalogue itself.`;
    addPage(
      path,
      pageShell({
        path,
        title,
        description,
        heading: `${KIND_LABEL[kind]} guides`,
        eyebrow: 'SILLAGE GUIDES',
        crumbs: [
          { label: 'Sillage', path: 'index.html' },
          { label: 'Guides', path: hubPath() },
          { label: KIND_LABEL[kind], path },
        ],
        body: `<p class="lead">${esc(hubIntro[kind])}</p>${statCards([
          [fmt(subjects.length), `${kind} with a guide`],
          [fmt(total), 'fragrances in the catalogue'],
        ])}<table><thead><tr><th scope="col">${esc(KIND_LABEL[kind].slice(0, -1))}</th><th scope="col" class="num">Scents</th><th scope="col" class="num">Share</th><th scope="col">${kind === 'notes' ? 'Largest family' : 'Most common note'}</th></tr></thead><tbody>${rows.join('')}</tbody></table>${relatedChips(
          path,
          Object.keys(guides)
            .filter(other => other !== kind)
            .map(other => ({ path: hubPath(other), label: `${KIND_LABEL[other]} guides` })),
        )}${methodBox({ path, total, version: catalogue.version })}`,
      }),
    );
  }

  const path = hubPath();
  const totalGuides = Object.values(guides).reduce((sum, subjects) => sum + subjects.length, 0);
  const topList = kind =>
    `<section><h2>Most listed ${kind}</h2><ul class="chips">${guides[kind]
      .slice(0, 10)
      .map(
        subject =>
          `<li><a href="${href(path, guidePath(kind, subject.slug))}">${esc(subject.name)} · ${fmt(subject.count)}</a></li>`,
      )
      .join('')}</ul><p class="note"><a href="${href(path, hubPath(kind))}">All ${fmt(guides[kind].length)} ${kind} guides ↗</a></p></section>`;
  addPage(
    path,
    pageShell({
      path,
      title: 'Fragrance guides: notes, brands, families and seasons | Sillage',
      description: `${fmt(totalGuides)} guides counted from the ${fmt(total)}-fragrance Sillage catalogue — notes, brands, families and seasons, with every figure computed from the catalogue itself.`,
      heading: 'Fragrance guides',
      eyebrow: 'SILLAGE GUIDES',
      crumbs: [
        { label: 'Sillage', path: 'index.html' },
        { label: 'Guides', path },
      ],
      body: `<p class="lead">Sillage's catalogue holds ${fmt(total)} fragrances. These ${fmt(totalGuides)} guides open it up by note, brand, family and season — every figure counted from the catalogue itself, with no invented reviews, ratings or prices.</p>${statCards([
        [fmt(guides.notes.length), 'note guides'],
        [fmt(guides.brands.length), 'brand guides'],
        [fmt(guides.families.length), 'family guides'],
        [fmt(guides.seasons.length), 'season guides'],
      ])}<p class="note">A guide is only published where the catalogue has enough coverage to say something real: notes in at least ${THRESHOLDS.notes} fragrances, brands with at least ${THRESHOLDS.brands} listed scents, families with at least ${THRESHOLDS.families}. Everything else is still searchable in the app.</p>${topList('notes')}${topList('brands')}${topList('families')}${topList('seasons')}<a class="cta" href="${href(path, 'index.html')}#explore">Explore the full catalogue ↗</a>${methodBox({ path, total, version: catalogue.version })}`,
    }),
  );

  const titles = new Set();
  for (const [pagePath, html] of pages) {
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    if (titles.has(title)) throw new Error(`Duplicate guide title "${title}" (${pagePath})`);
    titles.add(title);
  }
  return pages;
}

export function buildSitemap(pages) {
  const urls = [SITE, `${SITE}privacy.html`, `${SITE}data-notice.html`, ...[...pages.keys()].sort().map(canonicalOf)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(url => `  <url><loc>${url}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const catalogue = JSON.parse(readFileSync(join(root, 'explorer/dist/catalogue-all.json'), 'utf8'));
  if (!Array.isArray(catalogue.fragrances) || catalogue.fragrances.length < 500) {
    throw new Error('Catalogue looks too small to generate guides from; refusing to overwrite the shipped pages.');
  }
  const pages = buildGuidePages(catalogue);
  const guidesDir = join(root, 'explorer/dist/guides');
  rmSync(guidesDir, { recursive: true, force: true });
  for (const [path, html] of pages) {
    const target = join(root, 'explorer/dist', path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html);
  }
  writeFileSync(join(root, 'explorer/dist/sitemap.xml'), buildSitemap(pages));
  const guides = collectGuides(catalogue.fragrances);
  console.log(
    `Guides: ${pages.size} pages (${guides.notes.length} notes, ${guides.brands.length} brands, ` +
      `${guides.families.length} families, ${guides.seasons.length} seasons, plus hubs) ` +
      `from ${fmt(catalogue.fragrances.length)} fragrances → explorer/dist/guides/, sitemap.xml regenerated`,
  );
}
