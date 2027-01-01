// Community votes on longevity, trail and best season — honestly.
// A vote is one account's call per scent and question, stored on this
// device first and sent only when signed in (one vote per account is
// what keeps the result from being stuffed). Results come only from
// the server aggregate, are shown only once enough people have voted,
// and are never estimated, seeded or padded on the client. When the
// backend is unreachable or not set up yet, the section says so and
// the local vote simply waits. Loaded on first profile view, like
// Compare and Blind buy, so it stays off the first paint.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './backend.mjs';

export const votesKey = 'sillage-community-votes-v1';
// Below this many voters a result is noise and near-identifying, so
// neither the server nor this module will surface the counts.
export const MIN_COMMUNITY_VOTES = 5;

const strength = ['Light', 'Moderate', 'Strong', 'Very Strong'];
export const voteDimensions = [
  { id: 'longevity', label: 'Longevity', question: 'How long does it last on you?', options: strength },
  { id: 'sillage', label: 'The trail', question: 'How far does it project?', options: strength },
  { id: 'season', label: 'Best season', question: 'When does it wear best?', options: ['Spring', 'Summer', 'Autumn', 'Winter'] },
];
const dimensionById = new Map(voteDimensions.map(dimension => [dimension.id, dimension]));
const scentIdPattern = /^[a-z0-9][a-z0-9-]{0,119}$/;
export const validScentId = id => typeof id === 'string' && scentIdPattern.test(id);
const validValue = (dimension, value) =>
  dimensionById.get(dimension)?.options.includes(value) ?? false;

// Local state: { owner, votes: { scentId: { dimension: entry } } }.
// An entry is { value, pending, at }; value null with pending true is
// a retraction waiting to be sent. Owner is the account id the sent
// votes belong to, so pending votes are never uploaded under a
// different account after a sign-out and sign-in as someone else.
export const emptyVotes = () => ({ owner: '', votes: {} });

export function normaliseVotes(value) {
  const result = emptyVotes();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  if (typeof value.owner === 'string' && value.owner.length <= 64) result.owner = value.owner;
  const votes = value.votes;
  if (!votes || typeof votes !== 'object' || Array.isArray(votes)) return result;
  // Pending votes first: at the cap, a synced record the server still
  // holds drops before the vote the wearer just cast.
  const entries = Object.entries(votes).sort((a, b) =>
    Number(Object.values(b[1] || {}).some(vote => vote?.pending === true))
    - Number(Object.values(a[1] || {}).some(vote => vote?.pending === true)));
  for (const [scentId, entry] of entries) {
    if (!validScentId(scentId) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const clean = {};
    for (const dimension of voteDimensions) {
      const vote = entry[dimension.id];
      if (!vote || typeof vote !== 'object' || Array.isArray(vote)) continue;
      const pending = vote.pending === true;
      if (vote.value === null) {
        if (pending) clean[dimension.id] = { value: null, pending, at: finiteAt(vote.at) };
      } else if (validValue(dimension.id, vote.value)) {
        clean[dimension.id] = { value: vote.value, pending, at: finiteAt(vote.at) };
      }
    }
    if (Object.keys(clean).length) result.votes[scentId] = clean;
    if (Object.keys(result.votes).length >= 2000) break;
  }
  return result;
}
const finiteAt = at => (Number.isFinite(at) && at > 0 ? at : 0);

export const voteFor = (state, scentId, dimension) =>
  normaliseVotes(state).votes[scentId]?.[dimension] || null;

export function setVote(state, scentId, dimension, value, at = Date.now()) {
  const next = normaliseVotes(state);
  if (!validScentId(scentId) || !dimensionById.has(dimension)) return next;
  if (value !== null && !validValue(dimension, value)) return next;
  const entry = next.votes[scentId]?.[dimension];
  if (value === null && !entry) return next;
  if (entry && entry.value === value && entry.pending) return next;
  next.votes[scentId] = { ...next.votes[scentId],
    [dimension]: { value, pending: true, at: finiteAt(at) } };
  return next;
}

// Only the exact value that was sent is marked sent; a newer local
// change made while the request was in flight stays pending.
export function markVoteSynced(state, scentId, dimension, value) {
  const next = normaliseVotes(state);
  const entry = next.votes[scentId]?.[dimension];
  if (!entry || entry.value !== value) return next;
  if (value === null) {
    delete next.votes[scentId][dimension];
    if (!Object.keys(next.votes[scentId]).length) delete next.votes[scentId];
  } else {
    next.votes[scentId][dimension] = { ...entry, pending: false };
  }
  return next;
}

// Signing out keeps the local record but stops it counting later
// under whoever signs in next; voting again while signed in re-sends.
export function clearPendingVotes(state) {
  const next = normaliseVotes(state);
  for (const [scentId, entry] of Object.entries(next.votes)) {
    for (const [dimension, vote] of Object.entries(entry)) {
      if (vote.value === null) delete entry[dimension];
      else entry[dimension] = { ...vote, pending: false };
    }
    if (!Object.keys(entry).length) delete next.votes[scentId];
  }
  return next;
}

// The server copy of your own votes (another device, say) fills in
// anything you have not changed locally; a pending local change wins
// until it has been sent.
export function mergeMyVotes(state, scentId, mine, owner = '') {
  let next = normaliseVotes(state);
  if (!validScentId(scentId) || !mine || typeof mine !== 'object' || Array.isArray(mine)) return next;
  if (typeof owner === 'string' && owner && owner.length <= 64) {
    // A different account signed in without the sign-out clearing
    // running: pending votes cast under the old owner must never be
    // re-owned and flushed under the new one. They settle as local
    // records, exactly as clearPendingVotes leaves them.
    if (next.owner && next.owner !== owner) next = clearPendingVotes(next);
    next.owner = owner;
  }
  const entry = { ...next.votes[scentId] };
  for (const dimension of voteDimensions) {
    if (entry[dimension.id]?.pending) continue;
    if (validValue(dimension.id, mine[dimension.id])) {
      entry[dimension.id] = { value: mine[dimension.id], pending: false, at: entry[dimension.id]?.at || 0 };
    } else {
      delete entry[dimension.id];
    }
  }
  if (Object.keys(entry).length) next.votes[scentId] = entry;
  else delete next.votes[scentId];
  return next;
}

export function pendingVotes(state, limit = 20) {
  // Zero/negative limit sends nothing; NaN falls back to the default.
  const cap = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 20;
  const pending = [];
  if (!cap) return pending;
  for (const [scentId, entry] of Object.entries(normaliseVotes(state).votes)) {
    for (const dimension of voteDimensions) {
      const vote = entry[dimension.id];
      if (vote?.pending) pending.push({ scentId, dimension: dimension.id, value: vote.value });
      if (pending.length >= cap) return pending;
    }
  }
  return pending;
}

// A share is never rounded into unanimity or nothing: 249 of 250
// is 99%, the one dissent is 1%, and only a clean sweep says 100%.
const sharePercent = (count, total) => count >= total ? 100
  : Math.min(99, Math.max(1, Math.round(count / total * 100)));

// A server summary is trusted only when it adds up. Below the voter
// threshold the counts are dropped here as well as on the server, so
// no rendering path can show a small, identifying number.
export function normaliseSummary(raw) {
  const summary = {};
  for (const dimension of voteDimensions) {
    const row = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw[dimension.id] : null;
    summary[dimension.id] = { enough: false };
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const { total, counts } = row;
    if (!Number.isInteger(total) || total < MIN_COMMUNITY_VOTES || total > 10000000) continue;
    if (!counts || typeof counts !== 'object' || Array.isArray(counts)) continue;
    if (Object.keys(counts).some(option => !dimension.options.includes(option))) continue;
    const clean = {};
    let sum = 0;
    for (const option of dimension.options) {
      const count = counts[option] ?? 0;
      if (!Number.isInteger(count) || count < 0 || count > total) { sum = -1; break; }
      if (count) clean[option] = count;
      sum += count;
    }
    if (sum !== total) continue;
    const ranked = Object.entries(clean).sort((a, b) => b[1] - a[1]);
    const leader = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1])
      ? ranked[0][0] : null;
    summary[dimension.id] = {
      enough: true,
      total,
      counts: clean,
      leader,
      leaderShare: leader ? sharePercent(clean[leader], total) : null,
    };
  }
  return summary;
}

const normaliseMine = raw => {
  const mine = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const dimension of voteDimensions) {
      if (validValue(dimension.id, raw[dimension.id])) mine[dimension.id] = raw[dimension.id];
    }
  }
  return mine;
};

// The stored Supabase session is the same one account sync uses; the
// token is read, never refreshed here — sync owns that. An expired
// token means voting waits for the next sign-in, like sync does.
export function readSession(storage, now = Date.now()) {
  try {
    for (let index = 0; index < (storage?.length || 0); index += 1) {
      const key = storage.key(index);
      if (typeof key !== 'string' || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
      const session = JSON.parse(storage.getItem(key) || 'null');
      const token = session?.access_token;
      if (typeof token !== 'string' || !token) continue;
      if (Number.isFinite(session.expires_at) && session.expires_at * 1000 <= now + 30000) continue;
      let owner = '';
      try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (typeof payload.sub === 'string') owner = payload.sub;
      } catch { /* owner is only a guard; the server checks the token */ }
      return { token, owner };
    }
  } catch { /* storage unavailable: signed-out behaviour */ }
  return null;
}

export function createVoteClient({
  fetchImpl = globalThis.fetch,
  storage = globalThis.localStorage,
  baseUrl = SUPABASE_URL,
  anonKey = SUPABASE_ANON_KEY,
} = {}) {
  const rpc = async (name, body, token) => {
    const response = await fetchImpl(`${baseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token || anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: globalThis.AbortSignal?.timeout?.(8000),
    });
    return response;
  };
  const parse = async (response, signedIn) => {
    const data = await response.json().catch(() => null);
    return {
      ok: true,
      signedIn,
      summary: normaliseSummary(data?.summary),
      mine: normaliseMine(data?.mine),
    };
  };
  const failure = async response => {
    if (response.status === 401 || response.status === 403) return 'signed-out';
    if (response.status === 429) return 'rate-limited';
    if (response.status === 400) {
      const data = await response.json().catch(() => null);
      if (/too many/i.test(data?.message || '')) return 'rate-limited';
    }
    return 'unavailable';
  };

  // Reading results needs no account: aggregates only, thresholded.
  async function load(scentId) {
    if (!validScentId(scentId)) return { ok: false, reason: 'unavailable', signedIn: false };
    const session = readSession(storage);
    try {
      const response = await rpc('scent_vote_summary', { p_scent_id: scentId }, session?.token);
      if (!response.ok) return { ok: false, reason: await failure(response), signedIn: !!session };
      return { ...await parse(response, !!session), owner: session?.owner || '' };
    } catch {
      return { ok: false, reason: 'offline', signedIn: !!session };
    }
  }

  async function cast(scentId, dimension, value, expectedOwner = '') {
    const session = readSession(storage);
    if (!session) return { ok: false, reason: 'signed-out', signedIn: false };
    // A flush sends under the account it started with: if the stored
    // session changed hands mid-flush, the rest wait rather than
    // counting under whoever signed in next.
    if (expectedOwner && session.owner && session.owner !== expectedOwner) {
      return { ok: false, reason: 'different-account', signedIn: true };
    }
    if (!validScentId(scentId) || !dimensionById.has(dimension) ||
        (value !== null && !validValue(dimension, value))) {
      return { ok: false, reason: 'unavailable', signedIn: true };
    }
    try {
      const response = await rpc('cast_scent_vote',
        { p_scent_id: scentId, p_dimension: dimension, p_value: value }, session.token);
      if (!response.ok) return { ok: false, reason: await failure(response), signedIn: true };
      return { ...await parse(response, true), owner: session.owner };
    } catch {
      return { ok: false, reason: 'offline', signedIn: true };
    }
  }

  // Send waiting votes one at a time, stopping at the first reason
  // that would affect the rest. Returns the state to persist.
  async function flush(state, limit = 20) {
    let next = normaliseVotes(state);
    const session = readSession(storage);
    if (!session) return { state: next, sent: 0, reason: 'signed-out' };
    if (next.owner && session.owner && next.owner !== session.owner) {
      return { state: next, sent: 0, reason: 'different-account' };
    }
    let sent = 0;
    let summary = null;
    for (const pending of pendingVotes(next, limit)) {
      const result = await cast(pending.scentId, pending.dimension, pending.value, session.owner);
      if (!result.ok) return { state: next, sent, reason: result.reason, summary };
      next = markVoteSynced(next, pending.scentId, pending.dimension, pending.value);
      if (session.owner) next.owner = session.owner;
      summary = result.summary;
      sent += 1;
    }
    return { state: next, sent, reason: sent ? 'sent' : 'nothing-pending', summary };
  }

  return { load, cast, flush, signedIn: () => !!readSession(storage) };
}

const statusLine = (status, row) => {
  if (status === 'loading') return 'Checking community votes…';
  if (status === 'offline') return 'You are offline — community results load when you reconnect.';
  if (status !== 'ready') return 'Community results are not available yet.';
  if (!row?.enough) {
    return `Not enough votes yet — the result appears once at least ${MIN_COMMUNITY_VOTES} people have voted.`;
  }
  return row.leader
    ? `Community: ${row.leader} · ${row.leaderShare}% of ${row.total} votes`
    : `Community: no clear leader yet · ${row.total} votes`;
};

export function votesSectionHtml({ profile, state, summary = null, status = 'loading', signedIn = false }, esc) {
  const local = normaliseVotes(state).votes[profile.id] || {};
  const anyPending = voteDimensions.some(dimension => local[dimension.id]?.pending);
  const rows = voteDimensions.map(dimension => {
    const mine = local[dimension.id]?.value || null;
    const row = summary?.[dimension.id];
    const bars = status === 'ready' && row?.enough
      ? `<ul class="insights-bars vote-bars">${dimension.options.filter(option => row.counts[option]).map(option =>
          `<li><span class="insights-bar-label">${esc(option)}</span><span class="insights-bar" aria-hidden="true"><span class="insights-bar-fill${option === row.leader ? ' top' : ''}" style="width:${Math.max(4, Math.round(row.counts[option] / row.total * 100))}%"></span></span><span class="insights-bar-count">${sharePercent(row.counts[option], row.total)}%</span></li>`).join('')}</ul>`
      : '';
    return `<div class="vote-row"><h4>${esc(dimension.label)}</h4><p class="vote-question">${esc(dimension.question)}</p><div class="verdict-options vote-options" role="group" aria-label="${esc(dimension.label)} vote for ${esc(profile.name)}">${dimension.options.map(option =>
      `<button type="button" class="chip verdict-chip${mine === option ? ' selected' : ''}" data-vote-dimension="${dimension.id}" data-vote-value="${esc(option)}" aria-pressed="${mine === option}">${esc(option)}</button>`).join('')}</div><p class="vote-result" role="status">${esc(statusLine(status, row))}</p>${bars}</div>`;
  }).join('');
  const pendingNote = anyPending
    ? signedIn
      ? '<p class="vote-note" role="status">Your latest vote is saved on this device and will be sent when possible.</p>'
      : '<p class="vote-note" role="status">Saved on this device. Sign in to make it count — one vote per account keeps the result honest. <button type="button" class="text-button" data-open-backup>Sign in ↗</button></p>'
    : '';
  return `<section class="verdict-section votes-section" aria-label="Community votes"><h3>How it wears · community votes</h3><p class="layering-note">Worn it? Add your call. Results are anonymous totals from signed-in voters — never a rating, and nothing shows until enough people have voted. Tap your choice again to retract it.</p>${rows}${pendingNote}</section>`;
}

const readState = storage => {
  try { return normaliseVotes(JSON.parse(storage.getItem(votesKey) || 'null')); }
  catch { return emptyVotes(); }
};
const writeState = (storage, state) => {
  try { storage.setItem(votesKey, JSON.stringify(state)); } catch { /* visit-only */ }
};

// Drop pending flags after sign-out (see clearPendingVotes).
export function forgetPendingVotes(storage = globalThis.localStorage) {
  writeState(storage, clearPendingVotes(readState(storage)));
}
export function forgetAllVotes(storage = globalThis.localStorage) {
  try { storage.removeItem(votesKey); } catch { /* already gone */ }
}

// Wire the section into a profile slot: render from the device copy
// at once, then fold in the server aggregate and your server votes,
// sending anything pending. Every failure leaves the local vote and
// an honest status line — never an invented result.
export function mountVotes(slot, profile, esc, {
  client = createVoteClient(),
  storage = globalThis.localStorage,
} = {}) {
  if (!slot || !validScentId(profile?.id)) return;
  const mount = Symbol('votes');
  slot._votesMount = mount;
  const current = () => slot._votesMount === mount && slot.isConnected !== false;
  let state = readState(storage);
  let summary = null;
  let status = 'loading';
  const render = focusValue => {
    if (!current()) return;
    slot.innerHTML = votesSectionHtml(
      { profile, state, summary, status, signedIn: client.signedIn() }, esc);
    if (focusValue) {
      slot.querySelector(`[data-vote-dimension="${focusValue[0]}"][data-vote-value="${focusValue[1]}"]`)
        ?.focus({ preventScroll: true });
    }
  };
  slot.onclick = async event => {
    const button = event.target.closest?.('[data-vote-dimension]');
    if (!button || !current()) return;
    const dimension = button.dataset.voteDimension;
    const value = button.dataset.voteValue;
    const mine = state.votes[profile.id]?.[dimension]?.value || null;
    state = setVote(state, profile.id, dimension, mine === value ? null : value);
    writeState(storage, state);
    render([dimension, value]);
    const result = await client.flush(state);
    if (!current()) return;
    state = result.state;
    writeState(storage, state);
    if (result.summary && result.sent) { summary = result.summary; status = 'ready'; }
    else if (result.reason === 'offline') status = 'offline';
    else if (result.reason === 'unavailable' && status === 'loading') status = 'unavailable';
    render([dimension, value]);
  };
  render();
  (async () => {
    const loaded = await client.load(profile.id);
    if (!current()) return;
    if (loaded.ok) {
      summary = loaded.summary;
      status = 'ready';
      if (loaded.signedIn) state = mergeMyVotes(state, profile.id, loaded.mine, loaded.owner);
    } else {
      status = loaded.reason === 'offline' ? 'offline' : 'unavailable';
    }
    writeState(storage, state);
    render();
    if (client.signedIn() && pendingVotes(state).length) {
      const flushed = await client.flush(state);
      if (!current()) return;
      state = flushed.state;
      writeState(storage, state);
      if (flushed.sent) {
        const refreshed = await client.load(profile.id);
        if (!current()) return;
        if (refreshed.ok) { summary = refreshed.summary; status = 'ready'; }
      }
      render();
    }
  })();
}
