// Blind buy or sample first? A personal risk check for a scent you have
// not bought yet, worked out only from your own record: the bottles you
// own, your star ratings, your logged wears and your verdicts. There are
// no community scores to lean on, so nothing here invents any — when your
// record is too thin to judge, it says so instead of guessing.
//
// The verdict is a band (lower / medium / higher risk, or unknown), never
// a percentage: the signals behind it are listed in plain language so the
// reasoning can be checked, not just trusted. Notes are weighted by
// pyramid position (top 1, heart 2, base 3), matching similarProfiles.

import { familyLabel, findProfile, isEstimated, noteKey, normalise, occasionsOf } from './engine.mjs';
import { verdictFor, verdictLabels, validVerdictEntry } from './verdicts.mjs';
import { isRealDateTime, firstRating } from './journal.mjs';

export const blindBuyLevels = {
  lower: 'Lower risk',
  medium: 'Sample if you can',
  higher: 'Sample first',
  unknown: 'Not enough to judge yet',
  owned: 'Already yours',
};

const TIERS = [['topNotes', 1], ['middleNotes', 2], ['baseNotes', 3]];
const list = value => (Array.isArray(value) ? value : []);
const text = value => (typeof value === 'string' ? value.trim() : '');

function noteWeights(profile) {
  const out = new Map();
  for (const [key, weight] of TIERS) {
    for (const note of list(profile?.[key])) {
      const id = noteKey(note);
      if (!id) continue;
      const prev = out.get(id);
      if (!prev || weight > prev.weight) {
        out.set(id, { weight, label: text(note), base: weight === 3 });
      }
    }
  }
  return out;
}

const totalWeight = notes => [...notes.values()].reduce((sum, n) => sum + n.weight, 0);

function joinList(items) {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

// Your taste, split by how you actually responded to each scent. A profile
// can only sit on one side: a loved verdict outranks a low star rating for
// the same bottle, and the strongest signal sets the weight.
function tasteSets({ catalogue, collection, journal, verdicts, excludeId, now = new Date() }) {
  const positive = new Map(); // profile id -> {profile, weight, relation}
  const negative = new Map();
  const put = (map, profile, weight, relation) => {
    if (!profile || profile.id === excludeId) return;
    const prev = map.get(profile.id);
    if (!prev || weight > prev.weight) map.set(profile.id, { profile, weight, relation });
  };

  const ratings = journal?.ratings && typeof journal.ratings === 'object' ? journal.ratings : {};
  const wears = new Map();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const pastEntries = list(journal?.entries)
    .filter(entry => isRealDateTime(entry?.when) && Date.parse(entry.when) < endOfToday
      && !String(entry?.recordId || '').startsWith('demo-'));
  // One wear, one scent: filed against the bottle, its catalogue
  // profile or an old id, it counts once towards that scent — split
  // filings add up instead of the larger half standing for the whole.
  const profileOfRecord = new Map();
  for (const record of list(collection)) {
    if (!record?.id || !record.catalogueId) continue;
    const profile = findProfile(catalogue, record.catalogueId);
    if (profile) profileOfRecord.set(record.id, profile.id);
  }
  for (const entry of pastEntries) {
    const key = (entry?.catalogueId && findProfile(catalogue, entry.catalogueId)?.id)
      || profileOfRecord.get(entry?.recordId)
      || entry?.catalogueId || entry?.recordId;
    if (key) wears.set(key, (wears.get(key) || 0) + 1);
  }

  let owned = 0;
  for (const record of list(collection)) {
    if (!record || record.demo === true || String(record.id || '').startsWith('demo-')) continue;
    if (record.productType && record.productType !== 'fragrance') continue;
    // The basis line counts bottles owned, linked or not: a manual
    // bottle the catalogue cannot name is still on the shelf.
    owned += 1;
    const profile = record.catalogueId ? findProfile(catalogue, record.catalogueId) : null;
    if (!profile) continue;
    // A rating may sit on the bottle record or the catalogue profile
    // (tasteProfile and insights read both); reading only the record
    // put a 1-star scent on the positive side as "on your shelf".
    const rating = firstRating(ratings, [record.id, profile.id, record.catalogueId,
      ...(Array.isArray(profile.aliases) ? profile.aliases : [])]);
    const worn = wears.get(profile.id) || 0;
    if (rating >= 4) put(positive, profile, rating - 1, `Rated ${rating}★ by you`);
    else if (rating > 0 && rating <= 2) put(negative, profile, 2, `Rated ${rating}★ by you`);
    else put(positive, profile, 1, 'On your shelf');
    if (worn >= 5 && rating !== 1 && rating !== 2) {
      put(positive, profile, worn >= 10 ? 3 : 2, `Worn ${worn} times`);
    }
  }

  let verdictCount = 0;
  // One scent, one verdict: a legacy old-id entry beside its current
  // twin neither counts twice nor argues against the current call.
  const verdictRows = new Map();
  for (const [id, entry] of Object.entries(verdicts || {})) {
    const profile = findProfile(catalogue, id);
    if (!profile || !validVerdictEntry(entry)) continue;
    if (!verdictRows.has(profile.id) || id === profile.id) {
      verdictRows.set(profile.id, { profile, entry });
    }
  }
  for (const { profile, entry } of verdictRows.values()) {
    // The basis line claims the check was worked out from these
    // verdicts: a "want to try" on another scent weighs nothing, so
    // only decisive verdicts (and one on the target) count.
    if (entry.verdict !== 'want-to-try' || profile.id === excludeId) verdictCount += 1;
    if (entry.verdict === 'love') put(positive, profile, 3, 'You loved it');
    else if (entry.verdict === 'like') put(positive, profile, 2, 'You liked it');
    else if (entry.verdict === 'meh') put(negative, profile, 2, 'You called it meh');
    else if (entry.verdict === 'dislike') put(negative, profile, 3, 'Not for you');
  }
  // One side wins per profile, by weight; ties go to the positive record
  // (owning and wearing a bottle says more than one lukewarm verdict).
  for (const [id, row] of negative) {
    const rival = positive.get(id);
    if (rival && rival.weight >= row.weight) negative.delete(id);
    else if (rival) positive.delete(id);
  }
  // Likewise wears: only wears of a scent on either side of the
  // taste record, or of the target itself, shaped the check. Wears
  // of an unlinked manual scent are real wears, but not evidence here.
  const evidenceWears = [...positive.keys(), ...negative.keys(), excludeId]
    .reduce((sum, id) => sum + (wears.get(id) || 0), 0);
  return { positive, negative, owned, verdictCount, wears: evidenceWears,
    targetWears: wears.get(excludeId) || 0 };
}

// Note -> how many profiles on that side carry it, so a familiar note can
// be named with the evidence behind it ("runs through 6 scents you love").
function noteEvidence(rows) {
  const evidence = new Map();
  for (const { profile } of rows) {
    for (const [id, note] of noteWeights(profile)) {
      const row = evidence.get(id) || { label: note.label, count: 0 };
      row.count += 1;
      evidence.set(id, row);
    }
  }
  return evidence;
}

export function blindBuyCheck(profile, {
  catalogue = [], collection = [], journal = null, verdicts = {}, wishlistItem = null, now = new Date(),
} = {}) {
  if (!profile || !profile.id) return null;
  const targetNotes = noteWeights(profile);
  const targetTotal = totalWeight(targetNotes);
  const { positive, negative, owned, verdictCount, wears, targetWears } =
    tasteSets({ catalogue, collection, journal, verdicts, excludeId: profile.id, now });
  const basis = { owned, verdicts: verdictCount, wears, positive: positive.size, negative: negative.size };
  const signals = [];
  const add = (kind, weight, label, detail) => signals.push({ kind, weight, label, detail });
  let score = 0;

  const ownVerdict = verdictFor(verdicts, profile.id)
    || list(profile.aliases).map(alias => verdictFor(verdicts, alias)).find(Boolean) || null;
  const alreadyOwned = list(collection).some(record =>
    record && record.demo !== true && !String(record.id || '').startsWith('demo-')
    && (!record.productType || record.productType === 'fragrance')
    && (record.catalogueId === profile.id
      || (list(profile.aliases).includes(record.catalogueId))));
  if (alreadyOwned) {
    return {
      level: 'owned', headline: 'Already on your shelf.',
      summary: 'No blind buy to judge — this bottle is yours, so your journal and rating say more than any check could.',
      signals: [], closest: [], basis,
    };
  }

  if (ownVerdict?.verdict === 'love' || ownVerdict?.verdict === 'like') {
    score += ownVerdict.verdict === 'love' ? 5 : 4;
    add('for', 5, `You have tried it: “${verdictLabels[ownVerdict.verdict]}”`,
      'Your own verdict beats any prediction — this would not really be a blind buy.');
  } else if (ownVerdict?.verdict === 'meh' || ownVerdict?.verdict === 'dislike') {
    score -= ownVerdict.verdict === 'dislike' ? 6 : 4;
    add('against', 5, `You have tried it: “${verdictLabels[ownVerdict.verdict]}”`,
      'You already know how this lands on you. A full bottle would have to change your mind, not just confirm it.');
  } else if (ownVerdict?.verdict === 'want-to-try') {
    add('unknown', 2, 'Marked “want to try”',
      'It is on your list to sample, but you have not left a verdict yet — the check below is still a prediction.');
  }

  // Direct evidence outranks prediction: wears of this scent (a
  // finished bottle, a sample worked through) and a rating filed on
  // the profile are the wearer knowing it, not taste to infer from.
  // A decisive verdict already says it, so neither argues beside one.
  const ratings = journal?.ratings && typeof journal.ratings === 'object' ? journal.ratings : {};
  const ownRating = firstRating(ratings, [profile.id, ...list(profile.aliases)]);
  const decisive = ownVerdict && ownVerdict.verdict !== 'want-to-try';
  if (!decisive && targetWears) {
    score += targetWears >= 5 ? 4 : targetWears >= 3 ? 3 : 2;
    add('for', 5, `You have worn it ${targetWears} ${targetWears === 1 ? 'time' : 'times'}`,
      'Your journal already knows this scent on your skin — a bottle would be a return, not a blind buy.');
  }
  if (!decisive && ownRating >= 4) {
    score += ownRating === 5 ? 5 : 4;
    add('for', 5, `You rated it ${ownRating}★`,
      'Your own stars on this scent beat any prediction from the rest of the shelf.');
  } else if (!decisive && ownRating === 3) {
    add('unknown', 3, 'You rated it 3★',
      'Middle of the road on your own stars — a sample would say whether it has grown on you.');
  } else if (!decisive && ownRating > 0 && ownRating <= 2) {
    score -= ownRating === 1 ? 6 : 4;
    add('against', 5, `You rated it ${ownRating}★`,
      'Your own stars on this scent say a full bottle would have to change your mind.');
  }

  const positiveEvidence = noteEvidence([...positive.values()]);
  const negativeEvidence = noteEvidence([...negative.values()]);
  let familiarShare = null;
  if (targetTotal && positive.size) {
    const familiar = [...targetNotes].filter(([id]) => positiveEvidence.has(id));
    familiarShare = familiar.reduce((sum, [, n]) => sum + n.weight, 0) / targetTotal;
    const named = familiar
      .sort((a, b) => b[1].weight * positiveEvidence.get(b[0]).count
        - a[1].weight * positiveEvidence.get(a[0]).count)
      .slice(0, 3)
      .map(([id, n]) => `${n.label} (${positiveEvidence.get(id).count})`);
    if (familiarShare >= 0.65) {
      score += 3;
      add('for', 4, 'Built from notes you already reach for',
        `${joinList(named)} — the number is how many scents you own or love carry each note. Most of this pyramid is familiar ground.`);
    } else if (familiarShare >= 0.45) {
      score += 2;
      add('for', 3, 'Half familiar, half new',
        `${joinList(named)} run through your shelf and verdicts; the rest would be new territory.`);
    } else if (familiarShare >= 0.25) {
      score += 1;
      add('for', 2, 'Some familiar notes',
        `${joinList(named)} appear in scents you own or love, but most of this one is uncharted for you.`);
    } else if (familiarShare < 0.15) {
      score -= 2;
      add('against', 3, 'Almost none of your usual notes',
        'Barely any of this pyramid appears in the scents you own or love, so there is little in your record to predict it from.');
    }

    const newBase = [...targetNotes]
      .filter(([id, n]) => n.base && !positiveEvidence.has(id))
      .map(([, n]) => n.label);
    if (newBase.length >= 2) {
      score -= 2;
      add('against', 3, 'The dry-down is the gamble',
        `${joinList(newBase.slice(0, 3))} would be new in your collection — and base notes are what you live with longest.`);
    } else if (newBase.length === 1) {
      score -= 1;
      add('unknown', 2, `One new base note: ${newBase[0]}`,
        'Nothing you own or love dries down to it, so that part of the wear is untested.');
    } else if (![...targetNotes.values()].some(n => n.base)) {
      // 200 catalogue profiles list no base notes at all; "every base
      // note is familiar" would be vacuously true and misleading.
      add('unknown', 2, 'No dry-down listed',
        'The source lists no base notes for this one, so how it settles hours in is untested by this check.');
    } else if (targetNotes.size) {
      score += 1;
      add('for', 2, 'A dry-down you know',
        'Every base note here already appears in scents you own or love.');
    }
  }

  if (targetTotal && negative.size) {
    const risky = [...targetNotes].filter(([id]) =>
      negativeEvidence.has(id) && !positiveEvidence.has(id));
    const riskyShare = risky.reduce((sum, [, n]) => sum + n.weight, 0) / targetTotal;
    if (riskyShare >= 0.3) {
      score -= 3;
      add('against', 4, 'Notes from scents that missed for you',
        `${joinList(risky.slice(0, 3).map(([, n]) => n.label))} feature in scents you rated low or called meh — and in nothing you love.`);
    } else if (riskyShare >= 0.15) {
      score -= 1;
      add('against', 2, 'A note with a mixed record',
        `${joinList(risky.slice(0, 2).map(([, n]) => n.label))} show up in scents that missed for you.`);
    }
  }

  // Closest scents from your own record: reassuring when near, a warning
  // when so near it may simply duplicate a bottle you have.
  const closest = [...positive.values()].map(row => {
    const notes = noteWeights(row.profile);
    let shared = 0;
    const sharedNotes = [];
    for (const [id, n] of targetNotes) {
      const other = notes.get(id);
      if (other) { shared += n.weight + other.weight; sharedNotes.push(n.label); }
    }
    const overlap = targetTotal && totalWeight(notes)
      ? Math.round(100 * shared / (targetTotal + totalWeight(notes))) : 0;
    return {
      id: row.profile.id, name: row.profile.name, brand: row.profile.brand,
      relation: row.relation, overlap, sharedNotes: sharedNotes.slice(0, 4),
    };
  }).filter(row => row.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.name.localeCompare(b.name))
    .slice(0, 3);
  const nearest = closest[0];
  if (nearest && nearest.overlap >= 75) {
    score -= 2;
    add('against', 3, `Very close to ${nearest.brand} ${nearest.name}`,
      `It shares most of its pyramid with a scent already in your record (${nearest.relation.toLowerCase()}). Sample first to be sure it earns a separate place.`);
  } else if (nearest && nearest.overlap >= 45) {
    score += 1;
    add('for', 2, `In the family of ${nearest.brand} ${nearest.name}`,
      `Close enough to a scent in your record (${nearest.relation.toLowerCase()}) to feel familiar, different enough to be its own bottle.`);
  } else if (positive.size >= 3 && (!nearest || nearest.overlap < 20)) {
    score -= 1;
    add('against', 2, 'Nothing like it in your record',
      'No scent you own or love comes close, so this would be a leap rather than a variation.');
  }

  // Oriental displays as Amber everywhere in the app, so the two
  // spellings are one family here too — an Amber shelf is home
  // territory for an Oriental profile, not a first scent.
  const family = normalise(familyLabel(text(profile.family)));
  if (family && positive.size >= 2) {
    const known = [...positive.values()]
      .some(row => normalise(familyLabel(text(row.profile.family))) === family);
    if (known) {
      score += 1;
      add('for', 1, `${familyLabel(text(profile.family))} is home territory`,
        'You already own or love scents from this family.');
    } else {
      score -= 1;
      add('unknown', 1, `Your first ${familyLabel(text(profile.family)).toLowerCase()} scent`,
        'No bottle or verdict in your record comes from this family yet.');
    }
  }

  // Occasions count once however they are spelled: "Work", "work"
  // and "WORK" are one kind of day, not three chances to wear it.
  const occasions = new Set(occasionsOf(profile)
    .map(occasion => normalise(occasion)).filter(Boolean)).size;
  const guidanceEst = ['occasions', 'seasons'].some(field => isEstimated(profile, field))
    ? ' (wearing guidance estimated)' : '';
  const seasonNames = [...new Set(list(profile.seasons)
    .map(season => text(season).toLowerCase())
    .filter(season => ['spring', 'summer', 'autumn', 'winter'].includes(season)))];
  const seasons = seasonNames.length;
  if (occasions >= 5 && seasons >= 3) {
    score += 1;
    add('for', 1, 'Easy to reach for',
      `Rated for ${seasons} seasons and ${occasions} kinds of day${guidanceEst}, so a bottle would not wait for one occasion.`);
  } else if ((occasions > 0 && occasions <= 2) || seasons === 1) {
    score -= 1;
    add('against', 1, 'A narrow window',
      seasons === 1
        ? `Rated for ${seasonNames[0]} only${guidanceEst} — a blind buy gets fewer chances to prove itself.`
        : `Rated for very few kinds of day${guidanceEst}, so it would need to be exactly right to get worn.`);
  }

  if (profile.intensity === 'Very Strong' || profile.sillage === 'Very Strong') {
    score -= 1;
    const trailEst = ['intensity', 'sillage'].some(field => isEstimated(profile, field))
      ? ' The strength rating is estimated.' : '';
    add('against', 1, 'A very strong trail',
      `If it is not for you, a powerful scent is harder to wear quietly while you decide.${trailEst}`);
  }

  // A recorded £0 is a placeholder, not a price; it must not read as
  // "at your target" or "low stakes".
  const price = Number.isFinite(wishlistItem?.price) && wishlistItem.price > 0 ? wishlistItem.price : null;
  const target = Number.isFinite(wishlistItem?.targetPrice) && wishlistItem.targetPrice > 0 ? wishlistItem.targetPrice : null;
  if (price !== null && target !== null && price > target * 1.15) {
    score -= 1;
    add('against', 2, 'Above your target price',
      `The £${price.toFixed(2)} you saw is above your £${target.toFixed(2)} target — a sample costs little next to overpaying for a maybe.`);
  } else if (price !== null && target !== null && price <= target) {
    // The target is the wearer's own call on the money: £200 against
    // a £210 target is the target met, not a warning about the size
    // of the number. This branch once sat below the high-price ones,
    // so past £120 a target could never be met.
    score += 1;
    add('for', 1, 'At your target price',
      `The £${price.toFixed(2)} you saw is at or under the £${target.toFixed(2)} you set.`);
  } else if (price !== null && price >= 180) {
    score -= 2;
    add('against', 2, 'A lot riding on one bottle',
      `At the £${price.toFixed(2)} you recorded, a sample first is cheap insurance.`);
  } else if (price !== null && price >= 120) {
    score -= 1;
    add('against', 1, 'Not a throwaway price',
      `At the £${price.toFixed(2)} you recorded, it is worth a sample if one is easy to get.`);
  } else if (price !== null && price > 0 && price <= 60 && target === null) {
    // Under £60 is only low stakes against no target: £55 against a
    // £50 target is over the wearer's own line, however small.
    score += 1;
    add('for', 1, 'Low stakes',
      `At the £${price.toFixed(2)} you recorded, being wrong costs less than most samples and postage.`);
  }

  if (!targetTotal) {
    add('unknown', 3, 'No verified notes to judge from',
      'This profile carries no note pyramid, so the check can only use your verdict and its wearing tags.');
  }

  const judged = positive.size + negative.size;
  const thin = judged < 2 && !decisive && !targetWears && !ownRating;
  let level;
  if (thin) level = 'unknown';
  else if (score >= 4) level = 'lower';
  else if (score >= 0) level = 'medium';
  else level = 'higher';

  const headline = ownVerdict?.verdict === 'love'
    ? 'You have tried it — and loved it.'
    : ownVerdict?.verdict === 'like'
      ? 'You have tried it — and liked it.'
      : ownVerdict?.verdict === 'dislike'
        ? 'You already know: not for you.'
        : ownVerdict?.verdict === 'meh'
          ? 'You already know: it left you cold.'
          : targetWears >= 3 && ownRating !== 1 && ownRating !== 2
            ? 'You have worn it — not really blind.'
            : {
              lower: 'A safer blind buy — for you.',
              medium: 'Sample first if you can.',
              higher: 'Do not blind buy this one.',
              unknown: 'Not enough of your taste on record.',
            }[level];
  const summary = level === 'unknown'
    ? 'Add a few bottles you own, or leave verdicts on scents you have sampled, and this check can judge new scents against your actual taste.'
    : level === 'lower'
      ? 'Your own record points the same way: familiar notes, familiar territory. Still your call — skin chemistry has the final word.'
      : level === 'medium'
        ? 'There is enough in your favour to be interested, and enough untested to try it on skin before a full bottle.'
        : 'Your record argues against guessing here. A sample will tell you more in one wear than any profile page.';

  const order = { for: 0, against: 1, unknown: 2 };
  signals.sort((a, b) => order[a.kind] - order[b.kind] || b.weight - a.weight);
  return {
    level, headline, summary, basis, closest,
    familiarShare: familiarShare === null ? null : Math.round(familiarShare * 100),
    signals: [
      ...signals.filter(s => s.kind === 'for').slice(0, 5),
      ...signals.filter(s => s.kind === 'against').slice(0, 5),
      ...signals.filter(s => s.kind === 'unknown').slice(0, 3),
    ],
  };
}

// Wishlist triage counts, for the strip above the grid. Only judged
// entries count; unlinked or owned entries are reported separately so the
// numbers never imply more coverage than there is.
export function blindBuySummary(checks = []) {
  const counts = { lower: 0, medium: 0, higher: 0, unknown: 0, owned: 0, total: 0 };
  for (const check of list(checks)) {
    if (!check || !Object.hasOwn(counts, check.level)) continue;
    counts[check.level] += 1;
    counts.total += 1;
  }
  return counts;
}

// Profile section markup, kept with the maths so it loads lazily too.
// `esc` is the app's HTML escaper; every interpolated value goes through it.
export function blindBuySectionHtml(check, esc) {
  const marks = { for: '✓', against: '!', unknown: '?' };
  const filled = { lower: 1, medium: 2, higher: 3 }[check.level] || 0;
  const meter = [1, 2, 3].map(n => `<span class="${n <= filled ? 'on' : ''}"></span>`).join('');
  const { owned, verdicts, wears } = check.basis;
  const basis = `Worked out on this device from ${owned} ${owned === 1 ? 'bottle' : 'bottles'} you own, `
    + `${verdicts} ${verdicts === 1 ? 'verdict' : 'verdicts'} and ${wears} logged ${wears === 1 ? 'wear' : 'wears'} `
    + '— nothing from other people, and no score is invented.';
  const signals = check.signals.length
    ? `<ul class="blind-buy-signals">${check.signals.map((signal, i) =>
      `<li class="blind-buy-signal-${signal.kind}" style="--d:${Math.min(i, 5) * 45}ms"><span class="blind-buy-mark" aria-hidden="true">${marks[signal.kind]}</span>`
      + `<span><b>${esc(signal.label)}</b><small>${esc(signal.detail)}</small></span></li>`).join('')}</ul>` : '';
  const closest = check.closest.length
    ? `<div class="blind-buy-closest"><h3>Closest in your record</h3><ul>${check.closest.map(row =>
      `<li><button class="text-button" data-open="${esc(row.id)}">${esc(row.brand)} ${esc(row.name)} ↗</button> `
      + `<small>${esc(row.relation)} · shares ${esc(row.sharedNotes.join(', '))}</small></li>`).join('')}</ul></div>` : '';
  return `<section class="blind-buy blind-buy-section blind-buy-${check.level}" aria-label="Blind buy check">`
    + `<div class="blind-buy-head"><div><p class="eyebrow">BLIND BUY OR SAMPLE FIRST?</p>`
    + `<p class="blind-buy-headline">${esc(check.headline)}</p></div>`
    + `<span class="blind-buy-meter" aria-hidden="true">${meter}</span></div>`
    + `<p class="blind-buy-summary">${esc(check.summary)}</p>${signals}${closest}`
    + `<p class="blind-buy-basis">${esc(basis)}</p></section>`;
}

// Wishlist pill + triage strip markup, also lazy. Items without a linked
// catalogue profile are skipped, never guessed at.
export function blindBuyWishlistRows(items, context, esc) {
  const rows = [];
  for (const item of list(items)) {
    const profile = item?.catalogueId ? findProfile(context.catalogue, item.catalogueId) : null;
    if (!profile) continue;
    const check = blindBuyCheck(profile, { ...context, wishlistItem: item });
    if (!check) continue;
    const small = check.level === 'unknown' ? 'Add bottles or verdicts'
      : check.familiarShare !== null ? `${check.familiarShare}% familiar` : '';
    rows.push({
      itemId: item.id, check,
      html: `<button class="blind-buy-pill blind-buy-pill-${check.level}" data-open="${esc(profile.id)}" `
        + `aria-label="Blind buy check for ${esc(item.name)}: ${esc(check.headline)} View the full reasoning">`
        + `<span class="blind-buy-dot" aria-hidden="true"></span>${esc(blindBuyLevels[check.level])}`
        + `${small ? `<small>${esc(small)}</small>` : ''}</button>`,
    });
  }
  return rows;
}

export function blindBuyStripHtml(checks) {
  const counts = blindBuySummary(checks);
  if (!counts.total) return '';
  const parts = [];
  if (counts.lower) parts.push(`<b>${counts.lower}</b> lower risk`);
  if (counts.medium) parts.push(`<b>${counts.medium}</b> sample first if you can`);
  if (counts.higher) parts.push(`<b>${counts.higher}</b> sample first`);
  if (counts.owned) parts.push(`<b>${counts.owned}</b> already yours`);
  const unknown = counts.unknown
    ? ` ${counts.unknown} cannot be judged yet — add bottles you own or verdicts on scents you have sampled, `
      + 'and each wishlist scent is judged against your actual taste.' : '';
  return `<div class="blind-buy-strip"><p class="eyebrow">BLIND-BUY CHECK</p><p>`
    + `${parts.length ? `${parts.join(' · ')}.` : ''}${unknown} Tap a scent for the reasoning.</p></div>`;
}
