import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createUgcClient,
  prepareUgcPhoto,
  ugcSectionHtml,
  mountUgcPhoto,
} from '../dist/ugc-upload.mjs';
import { ugcAttestations } from '../dist/ugc-photo.mjs';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const profile = { id: 'example-scent', name: 'Example' };
const token = `x.${Buffer.from(JSON.stringify({ sub: 'user-1' })).toString('base64url')}.y`;
const signedInStorage = {
  length: 1,
  key: i => (i === 0 ? 'sb-project-auth-token' : null),
  getItem: () => JSON.stringify({ access_token: token, expires_at: 9999999999 }),
};
const signedOutStorage = { length: 0, key: () => null, getItem: () => null };
const input = {
  catalogueId: 'example-scent',
  creditName: 'A Wearer',
  note: '',
  ownPhoto: true,
  notAiGenerated: true,
  ccByGrant: true,
};
const prepared = {
  blob: new Blob(['pixels'], { type: 'image/jpeg' }),
  format: 'jpeg',
  mediaType: 'image/jpeg',
  sizeBytes: 6,
  width: 800,
  height: 1000,
};

test('the section stays hidden until the backend table exists', async () => {
  const missing = createUgcClient({
    storage: signedInStorage,
    fetchImpl: async () => Response.json(
      { code: 'PGRST205', message: "Could not find the table 'public.ugc_bottle_photos'" },
      { status: 404 }),
  });
  assert.equal((await missing.probe(profile.id)).state, 'unavailable');
  const slot = { innerHTML: 'untouched', isConnected: true };
  mountUgcPhoto(slot, profile, esc, { client: missing });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(slot.innerHTML, '', 'no form is offered with nowhere for a photo to go');
});

test('signed out, the public view decides whether to invite sign-in', async () => {
  const present = createUgcClient({
    storage: signedOutStorage,
    fetchImpl: async url => {
      assert.match(url, /ugc_bottle_photos_approved/);
      return Response.json([]);
    },
  });
  assert.equal((await present.probe(profile.id)).state, 'signed-out');
  const html = ugcSectionHtml({ profile, state: 'signed-out' }, esc);
  assert.match(html, /Sign in/);
  assert.doesNotMatch(html, /type="file"/, 'no upload is offered signed out');
});

test('a pending submission is reported as awaiting review, never live', async () => {
  const client = createUgcClient({
    storage: signedInStorage,
    fetchImpl: async () => Response.json([{ status: 'pending-moderation' }]),
  });
  assert.equal((await client.probe(profile.id)).state, 'pending');
  const html = ugcSectionHtml({ profile, state: 'pending' }, esc);
  assert.match(html, /awaiting review/);
  assert.match(html, /not live yet/);
});

test('the form carries the exact attestations and the moderation promise', () => {
  const html = ugcSectionHtml({ profile, state: 'ready' }, esc);
  for (const wording of Object.values(ugcAttestations)) {
    assert.ok(html.includes(esc(wording)), 'attestation wording is not retyped');
  }
  assert.match(html, /nothing is published automatically/);
  assert.match(html, /strip location metadata/);
  assert.match(html, /accept="image\/jpeg,image\/png,image\/webp"/);
  assert.match(html, /name="creditName" maxlength="80"/);
});

test('submit uploads to the private bucket, then inserts a pending record', async () => {
  const calls = [];
  const client = createUgcClient({
    storage: signedInStorage,
    uuid: () => 'photo-1',
    fetchImpl: async (url, options = {}) => {
      calls.push({ url, method: options.method || 'GET', body: options.body });
      if (url.includes('/storage/v1/object/')) return Response.json({ Key: 'x' });
      return Response.json([{ status: 'pending-moderation' }], { status: 201 });
    },
  });
  const result = await client.submit(input, prepared, { catalogueIds: ['example-scent'] });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'pending-moderation');
  assert.match(calls[0].url, /\/storage\/v1\/object\/ugc-bottle-photos\/user-1\/photo-1\.jpg$/);
  const record = JSON.parse(calls[1].body);
  assert.equal(record.status, 'pending-moderation');
  assert.equal(record.storage_path, 'user-1/photo-1.jpg');
  assert.equal(record.licence, 'CC BY 4.0');
  assert.equal(record.exact_variant_confirmed, false);
  assert.equal(record.reviewed_by, null);
});

test('submit refuses missing attestations before any upload', async () => {
  let called = false;
  const client = createUgcClient({
    storage: signedInStorage,
    fetchImpl: async () => { called = true; return Response.json([]); },
  });
  const result = await client.submit(
    { ...input, ccByGrant: false }, prepared, { catalogueIds: ['example-scent'] });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'invalid');
  assert.equal(called, false);
});

test('a second pending photo for the same scent is turned away kindly', async () => {
  const client = createUgcClient({
    storage: signedInStorage,
    uuid: () => 'photo-2',
    fetchImpl: async url => (url.includes('/storage/v1/object/')
      ? Response.json({})
      : Response.json({ code: '23505' }, { status: 409 })),
  });
  const result = await client.submit(input, prepared, { catalogueIds: ['example-scent'] });
  assert.deepEqual(result, { ok: false, reason: 'already-pending' });
});

test('preparing a photo re-encodes it, dropping the original bytes', async () => {
  const drawn = [];
  const result = await prepareUgcPhoto(
    { type: 'image/jpeg', size: 999999 },
    {
      decode: async () => ({ width: 800, height: 1000, close() {} }),
      makeCanvas: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: (...args) => drawn.push(args) }),
        toBlob: (callback, type) => callback(new Blob(['clean'], { type })),
      }),
    });
  assert.equal(result.ok, true);
  assert.equal(result.format, 'jpeg');
  assert.equal(result.sizeBytes, 5, 'the uploaded size is the re-encoded size');
  assert.equal(drawn.length, 1);
});

test('a photo that cannot be re-encoded is never uploaded as the original', async () => {
  const result = await prepareUgcPhoto(
    { type: 'image/jpeg', size: 10 },
    { decode: async () => { throw new Error('bad image'); } });
  assert.equal(result.ok, false);
  assert.match(result.errors[0].message, /could not be read/);
  const unsupported = await prepareUgcPhoto({ type: 'image/gif', size: 10 });
  assert.equal(unsupported.ok, false);
});

test('the explorer wires the slot lazily and precaches both modules', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /import\('\.\/ugc-upload\.mjs'\)/, 'loaded on profile view, not first paint');
  assert.match(app, /id="ugc-photo-slot"/, 'the detail body carries the slot');
  assert.match(app, /ugcProfile\(f\)/, 'opening a profile mounts it');
  const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'ugc-upload\.mjs'/);
  assert.match(sw, /'ugc-photo\.mjs'/);
});

test('the monogram tile asks owners for a photo where it invites one', () => {
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  // Explore and recommendation cards and the scent profile prompt;
  // the plain wording stays for owned, wishlist, compare and similar.
  assert.match(app, /Own this bottle\? Offer your photo/);
  // The invitation only shows where no photo exists: the monogram
  // underlay also sits beneath a real photo, and a failed image load
  // must not solicit a photo the catalogue already carries.
  assert.match(app, /prompt&&!photo\?\.path\?'<small class="bottle-mono-prompt">/);
  assert.match(app, /Bottle photo unavailable/);
  assert.equal((app.match(/bottle\(f,false,true\)/g) || []).length, 2);
  assert.match(app, /bottle\(f,true,true\)/);
  // The profile button exists only when the photo index loaded and
  // carries no verified photo, and takes the wearer to the form, or
  // says honestly that submissions are shut.
  assert.match(app, /photosLoaded&&!photos\[f\.id\]\?\.path\?'<button class="button outline small" data-ugc-prompt>Own this\? Offer your photo/);
  assert.match(app, /data-ugc-prompt/);
  assert.match(app, /Photo submissions are not open yet/);
  assert.match(app, /#ugc-photo-slot/);
});

test('submit trusts the blob, not the size claimed beside it', async () => {
  let called = false;
  const client = createUgcClient({
    storage: signedInStorage,
    fetchImpl: async () => { called = true; return Response.json([]); },
  });
  const lying = { ...prepared, sizeBytes: 10,
    blob: new Blob(['x'.repeat(16_000_000)], { type: 'image/jpeg' }) };
  const result = await client.submit(input, lying, { catalogueIds: ['example-scent'] });
  assert.equal(result.ok, false);
  assert.equal(called, false, 'an over-limit blob never leaves the device');
  const traversal = createUgcClient({
    storage: signedInStorage, uuid: () => '../../pwn',
    fetchImpl: async () => { called = true; return Response.json([]); },
  });
  assert.equal((await traversal.submit(input, prepared,
    { catalogueIds: ['example-scent'] })).ok, false);
  assert.equal(called, false);
});

test('a failed record insert removes the uploaded bytes or says it could not', async () => {
  const calls = [];
  const client = createUgcClient({
    storage: signedInStorage, uuid: () => 'photo-3',
    fetchImpl: async (url, options = {}) => {
      calls.push(`${options.method || 'GET'} ${url}`);
      if (options.method === 'DELETE') return Response.json({}, { status: 500 });
      if (url.includes('/storage/v1/object/')) return Response.json({});
      return Response.json({}, { status: 500 });
    },
  });
  const result = await client.submit(input, prepared, { catalogueIds: ['example-scent'] });
  assert.equal(result.reason, 'uploaded-unrecorded');
  assert.equal(result.uploaded, true);
  assert.ok(calls.some(call => call.startsWith('DELETE ')), 'cleanup was attempted');
});

test('preparing a large photo scales it to a canvas phones can hold', async () => {
  // A 48MP phone photo drawn at full size exceeds mobile canvas
  // area limits (toBlob returns null, preparation fails) and its
  // re-encode can pass the 15MB upload cap. Scale the longest side
  // to 2400px — past the 2000px the published bottles use — and
  // report the scaled dimensions truthfully. Small photos keep
  // their size; nothing is upscaled.
  const drawn = [];
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage: (...args) => drawn.push(args) }),
    toBlob: (callback, type) => callback(new Blob(['clean'], { type })),
  };
  const result = await prepareUgcPhoto(
    { type: 'image/jpeg', size: 20_000_000 },
    { decode: async () => ({ width: 8064, height: 6048, close() {} }),
      makeCanvas: () => canvas });
  assert.equal(result.ok, true);
  assert.equal(result.width, 2400);
  assert.equal(result.height, 1800);
  assert.equal(canvas.width, 2400);
  assert.equal(canvas.height, 1800);
  assert.deepEqual(drawn[0].slice(1), [0, 0, 2400, 1800]);
});
