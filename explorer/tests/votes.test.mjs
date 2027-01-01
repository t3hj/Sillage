import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MIN_COMMUNITY_VOTES, voteDimensions, normaliseVotes, setVote, voteFor,
  markVoteSynced, clearPendingVotes, mergeMyVotes, pendingVotes,
  normaliseSummary, readSession, createVoteClient, votesSectionHtml,
} from '../dist/votes.mjs';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const profile = { id: 'dior-sauvage-edt', name: 'Sauvage', brand: 'Dior' };
const tokenFor = sub => {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode({ sub })}.signature`;
};
const storageWith = entries => {
  const map = new Map(Object.entries(entries));
  return {
    get length() { return map.size; },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key),
  };
};
const signedInStorage = (sub = 'user-1') => storageWith({
  'sb-project-auth-token': JSON.stringify({
    access_token: tokenFor(sub),
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  }),
});
const summaryPayload = {
  summary: {
    longevity: { total: 13, counts: { Strong: 8, Moderate: 5 } },
    sillage: { total: 3, counts: { Strong: 3 } },
    season: { total: 6, counts: { Winter: 3, Autumn: 3 } },
  },
  mine: { longevity: 'Strong' },
};

test('local votes persist, retract as tombstones and survive junk input', () => {
  let state = setVote(null, profile.id, 'longevity', 'Strong', 1000);
  state = setVote(state, profile.id, 'season', 'Winter', 1001);
  assert.deepEqual(voteFor(state, profile.id, 'longevity'),
    { value: 'Strong', pending: true, at: 1000 });
  // Changing your mind replaces the one vote; retracting leaves a
  // pending tombstone so the server copy is removed too.
  state = setVote(state, profile.id, 'longevity', 'Moderate', 1002);
  state = setVote(state, profile.id, 'longevity', null, 1003);
  assert.deepEqual(voteFor(state, profile.id, 'longevity'),
    { value: null, pending: true, at: 1003 });
  assert.deepEqual(pendingVotes(state).map(vote => vote.dimension), ['longevity', 'season']);
  // Only the value actually sent is marked sent.
  const resent = setVote(state, profile.id, 'season', 'Autumn', 1004);
  assert.equal(voteFor(markVoteSynced(resent, profile.id, 'season', 'Winter'),
    profile.id, 'season').pending, true, 'a newer local change stays pending');
  const synced = markVoteSynced(state, profile.id, 'longevity', null);
  assert.equal(voteFor(synced, profile.id, 'longevity'), null, 'sent tombstone is dropped');
  // Invalid dimensions, values and ids never enter the record.
  for (const [id, dimension, value] of [
    [profile.id, 'rating', 'Strong'], [profile.id, 'season', 'Strong'],
    ['Bad Id!', 'season', 'Winter'], [profile.id, 'longevity', 'Eternal'],
  ]) assert.deepEqual(setVote(null, id, dimension, value), { owner: '', votes: {} });
  assert.deepEqual(normaliseVotes({ owner: 7, votes: { [profile.id]: {
    longevity: { value: 'Eternal', pending: true }, season: { value: null, pending: false },
    sillage: { value: 'Light', pending: 'yes', at: 'x' },
  }, '__proto__': { season: { value: 'Winter', pending: true } } } }),
    { owner: '', votes: { [profile.id]: { sillage: { value: 'Light', pending: false, at: 0 } } } });
});

test('sign-out stops pending votes counting under the next account', () => {
  let state = setVote(null, profile.id, 'longevity', 'Strong');
  state = setVote(state, profile.id, 'season', 'Winter');
  state = markVoteSynced(state, profile.id, 'season', 'Winter');
  state = setVote(state, profile.id, 'season', null);
  const cleared = clearPendingVotes(state);
  assert.deepEqual(voteFor(cleared, profile.id, 'longevity').pending, false,
    'the local record stays, marked as not to send');
  assert.equal(voteFor(cleared, profile.id, 'season'), null, 'an unsent retraction is forgotten');
  assert.deepEqual(pendingVotes(cleared), []);
});

test('server votes fill in other devices without overriding pending changes', () => {
  let state = setVote(null, profile.id, 'longevity', 'Light');
  state = mergeMyVotes(state, profile.id, { longevity: 'Strong', season: 'Autumn' }, 'user-1');
  assert.equal(state.owner, 'user-1');
  assert.equal(voteFor(state, profile.id, 'longevity').value, 'Light', 'pending local change wins');
  assert.deepEqual(voteFor(state, profile.id, 'season'),
    { value: 'Autumn', pending: false, at: 0 });
  // Retracted on another device: the non-pending local copy goes too.
  state = markVoteSynced(state, profile.id, 'longevity', 'Light');
  state = mergeMyVotes(state, profile.id, { longevity: 'Light' }, 'user-1');
  assert.equal(voteFor(state, profile.id, 'season'), null);
  assert.deepEqual(mergeMyVotes(state, profile.id, null), normaliseVotes(state));
});

test('summaries below the threshold expose no counts at all', () => {
  const summary = normaliseSummary(summaryPayload.summary);
  assert.equal(MIN_COMMUNITY_VOTES, 5);
  assert.deepEqual(summary.sillage, { enough: false },
    'three votes are "not enough yet", never a number on screen');
  assert.equal(summary.longevity.enough, true);
  assert.equal(summary.longevity.leader, 'Strong');
  assert.equal(summary.longevity.leaderShare, 62);
  assert.equal(summary.season.leader, null, 'a tie names no leader');
  // Counts that do not add up, junk options and missing rows are dropped.
  for (const raw of [
    { longevity: { total: 9, counts: { Strong: 8 } } },
    { longevity: { total: 9, counts: { Strong: 9, Eternal: 0 } } },
    { longevity: { total: '9', counts: { Strong: 9 } } },
    { longevity: null }, null, 'votes',
  ]) assert.deepEqual(normaliseSummary(raw).longevity, { enough: false });
});

test('the section is honest in every state and never invents a result', () => {
  const state = setVote(null, profile.id, 'longevity', 'Strong');
  const ready = votesSectionHtml({
    profile, state, summary: normaliseSummary(summaryPayload.summary),
    status: 'ready', signedIn: true,
  }, esc);
  assert.match(ready, /Community: Strong · 62% of 13 votes/);
  assert.match(ready, /Not enough votes yet — the result appears once at least 5 people have voted\./);
  assert.match(ready, /Community: no clear leader yet · 6 votes/);
  assert(!/(?<!\d)3 votes/.test(ready), 'the below-threshold count never renders');
  assert.match(ready, /data-vote-dimension="longevity" data-vote-value="Strong" aria-pressed="true"/);
  assert.match(ready, /will be sent when possible/, 'a pending vote says it is pending');
  for (const dimension of voteDimensions) assert.match(ready, new RegExp(dimension.question.replace('?', '\\?')));
  const signedOut = votesSectionHtml({ profile, state, status: 'ready', signedIn: false }, esc);
  assert.match(signedOut, /Saved on this device\. Sign in to make it count/);
  assert.match(signedOut, /data-open-backup/);
  for (const [status, line] of [
    ['loading', /Checking community votes…/],
    ['offline', /You are offline — community results load when you reconnect\./],
    ['unavailable', /Community results are not available yet\./],
  ]) {
    const html = votesSectionHtml({ profile, state: null, status, signedIn: false }, esc);
    assert.match(html, line, status);
    assert(!/Community: /.test(html), `${status} shows no result`);
    assert(!/% of \d+ votes/.test(html), `${status} shows no share`);
  }
});

test('reading results works signed out; casting needs the stored session', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return Response.json(summaryPayload);
  };
  const anon = createVoteClient({ fetchImpl, storage: storageWith({}), baseUrl: 'https://db.test', anonKey: 'anon-key' });
  const loaded = await anon.load(profile.id);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.signedIn, false);
  assert.equal(calls[0].url, 'https://db.test/rest/v1/rpc/scent_vote_summary');
  assert.deepEqual(calls[0].body, { p_scent_id: profile.id });
  assert.equal(calls[0].options.headers.Authorization, 'Bearer anon-key');
  assert.deepEqual(await anon.cast(profile.id, 'longevity', 'Strong'),
    { ok: false, reason: 'signed-out', signedIn: false });
  assert.equal(calls.length, 1, 'a signed-out cast never reaches the network');

  const signedIn = createVoteClient({
    fetchImpl, storage: signedInStorage(), baseUrl: 'https://db.test', anonKey: 'anon-key',
  });
  const cast = await signedIn.cast(profile.id, 'season', null);
  assert.equal(cast.ok, true);
  assert.deepEqual(calls[1].body, { p_scent_id: profile.id, p_dimension: 'season', p_value: null });
  assert.match(calls[1].options.headers.Authorization, /^Bearer ey/);
  assert.equal(cast.owner, 'user-1');
});

test('a missing backend, rate limit and offline all degrade without fake data', async () => {
  const client = (fetchImpl, storage = signedInStorage()) =>
    createVoteClient({ fetchImpl, storage, baseUrl: 'https://db.test', anonKey: 'anon-key' });
  // Migration not applied yet: PostgREST 404s the unknown function.
  const missing = client(async () => Response.json({ message: 'not found' }, { status: 404 }));
  assert.deepEqual(await missing.load(profile.id),
    { ok: false, reason: 'unavailable', signedIn: true });
  assert.equal((await missing.cast(profile.id, 'season', 'Winter')).reason, 'unavailable');
  const limited = client(async () =>
    Response.json({ message: 'Too many votes; try again later' }, { status: 400 }));
  assert.equal((await limited.cast(profile.id, 'season', 'Winter')).reason, 'rate-limited');
  const offline = client(async () => { throw Error('offline'); });
  assert.equal((await offline.load(profile.id)).reason, 'offline');
  // An expired stored session is signed-out behaviour, not a 401 loop.
  const expired = storageWith({ 'sb-project-auth-token': JSON.stringify({
    access_token: tokenFor('user-1'), expires_at: Math.floor(Date.now() / 1000) - 60,
  }) });
  assert.equal(readSession(expired), null);
  assert.equal(client(async () => Response.json({}), expired).signedIn(), false);
});

test('flush sends pending votes once, in order, and stops at blockers', async () => {
  const sent = [];
  const fetchImpl = async (url, options) => {
    sent.push(JSON.parse(options.body));
    return Response.json(summaryPayload);
  };
  const client = createVoteClient({
    fetchImpl, storage: signedInStorage(), baseUrl: 'https://db.test', anonKey: 'anon-key',
  });
  let state = setVote(null, profile.id, 'longevity', 'Strong');
  state = setVote(state, 'amber-one', 'season', 'Winter');
  const flushed = await client.flush(state);
  assert.equal(flushed.sent, 2);
  assert.deepEqual(sent.map(body => [body.p_scent_id, body.p_dimension]),
    [[profile.id, 'longevity'], ['amber-one', 'season']]);
  assert.deepEqual(pendingVotes(flushed.state), []);
  assert.equal(flushed.state.owner, 'user-1');
  assert.equal(flushed.summary.longevity.leader, 'Strong');
  // Another account's pending votes are never uploaded as yours.
  const other = { ...setVote(null, profile.id, 'season', 'Winter'), owner: 'someone-else' };
  const blocked = await client.flush(other);
  assert.equal(blocked.reason, 'different-account');
  assert.equal(blocked.sent, 0);
  assert.equal(sent.length, 2, 'nothing was sent for the other account');
  // A blocker mid-flush keeps the rest pending for next time.
  let calls = 0;
  const flaky = createVoteClient({
    fetchImpl: async () => (++calls === 1
      ? Response.json(summaryPayload)
      : Response.json({ message: 'nope' }, { status: 404 })),
    storage: signedInStorage(), baseUrl: 'https://db.test', anonKey: 'anon-key',
  });
  const partial = await flaky.flush(state);
  assert.equal(partial.sent, 1);
  assert.equal(partial.reason, 'unavailable');
  assert.equal(pendingVotes(partial.state).length, 1);
});

test('the migration keeps votes anonymous, one per account, and thresholded', () => {
  const sql = readFileSync(new URL('../server/community-votes.sql', import.meta.url), 'utf8');
  assert.match(sql, /primary key \(user_id, scent_id, dimension\)/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.scent_votes from anon, authenticated/);
  assert(!/create policy/i.test(sql), 'no direct table access: RPCs only');
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = ''/);
  assert.match(sql, /auth\.uid\(\) is null/);
  assert.match(sql, /total >= 5/, 'small results are suppressed on the server too');
  assert.match(sql, /interval '1 hour'/, 'casting is rate limited');
  assert.match(sql, /grant execute on function public\.scent_vote_summary\(text\) to anon, authenticated/);
  assert.match(sql, /grant execute on function public\.cast_scent_vote\(text, text, text\) to authenticated/);
  assert(!/grant execute on function public\.cast_scent_vote[^;]*anon/.test(sql),
    'anonymous visitors cannot cast');
  for (const value of ['Light', 'Moderate', 'Strong', 'Very Strong',
    'Spring', 'Summer', 'Autumn', 'Winter']) assert.match(sql, new RegExp(`'${value}'`));
});

test('pending vote limits cap honestly and timestamps stay numeric', () => {
  const state = setVote({ owner: '', votes: {} }, 'abc', 'longevity', 'Light', 'not-a-time');
  assert.equal(state.votes.abc.longevity.at, 0);
  assert.deepEqual(pendingVotes(state, 0), []);
  assert.deepEqual(pendingVotes(state, -1), []);
  assert.equal(pendingVotes(state, NaN).length, 1);
  assert.equal(pendingVotes(state, 1).length, 1);
});

test('a pending vote survives the local cap ahead of synced records', () => {
  const votes = {};
  for (let i = 0; i < 2000; i++) {
    votes[`s${i}`] = { longevity: { value: 'Strong', pending: false, at: 1 } };
  }
  const next = setVote({ owner: '', votes }, 'new-scent', 'longevity', 'Strong', 2);
  const kept = normaliseVotes(next);
  assert.equal(Object.keys(kept.votes).length, 2000);
  assert.ok(kept.votes['new-scent']);
});

test('a new account never inherits pending votes from the old owner', () => {
  const state = { owner: 'alice', votes: {
    [profile.id]: { longevity: { value: 'Strong', pending: true, at: 1 },
      season: { value: null, pending: true, at: 2 } },
  } };
  const merged = mergeMyVotes(state, 'other-scent', { longevity: 'Light' }, 'bob');
  assert.equal(merged.owner, 'bob');
  assert.deepEqual(pendingVotes(merged), [],
    'alice\'s unsent vote and retraction do not flush under bob');
  assert.equal(voteFor(merged, profile.id, 'longevity').pending, false);
  assert.equal(voteFor(merged, profile.id, 'season'), null);
});

test('vote shares never round a dissent away or a vote to nothing', () => {
  // 249 of 250 read as "100% of 250 votes" with the one dissenting
  // bar labelled 0%: both roundings invent unanimity that is not there.
  const summary = normaliseSummary({
    longevity: { total: 250, counts: { Strong: 249, Light: 1 } },
  });
  assert.equal(summary.longevity.leaderShare, 99);
  const html = votesSectionHtml(
    { profile, state: null, summary, status: 'ready', signedIn: false }, esc);
  assert.match(html, /Community: Strong · 99% of 250 votes/);
  assert.match(html, /insights-bar-count">1%<\/span>/);
  assert(!/insights-bar-count">0%<\/span>/.test(html));
  // A genuinely unanimous result still says 100%.
  assert.equal(normaliseSummary({
    longevity: { total: 5, counts: { Strong: 5 } },
  }).longevity.leaderShare, 100);
});
