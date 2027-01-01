import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyChanges,normaliseChanges,makeBackup,parseBackup,backupSummary,restoreBackup,storageKeys} from '../dist/storage.mjs';
import {mergeCollection,searchCollection} from '../dist/collection.mjs';
import {rankFragrances} from '../dist/engine.mjs';
import {searchCatalogue} from '../dist/search.mjs';
import {seed,catalogue} from './fixtures.mjs';
const prefs={weatherMode:'manual',weather:'Warm',occasion:'University',note:'Iris',location:{name:'London',latitude:51.5,longitude:-0.1},snapshot:{current:{temperature_2m:12}}};
const memory=()=>{const data=new Map();return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};};

test('collection and catalogue search tolerate accents, apostrophes, punctuation and a small typo',()=>{
  assert(searchCollection(seed,'terre dhermes','all',catalogue).some(r=>r.catalogueId==='hermes-terre-dhermes-parfum'));
  assert(searchCollection(seed,'vanila','all',catalogue).some(r=>r.catalogueId==='tom-ford-noir-extreme'));
  assert(searchCatalogue(catalogue,{query:'l’homme prada'}).some(f=>f.id==='prada-lhomme-edt'));
  assert(searchCatalogue(catalogue,{query:'noir extreme eau de parfum'}).some(f=>f.id==='tom-ford-noir-extreme'));
  assert.equal(searchCollection(seed,'zyxwvu-no-such-fragrance','all',catalogue).length,0);
});
test('a personal note does not block a later source correction to the same bottle',()=>{
  const original=seed[0],edit={...original,note:'My favourite for campus'};
  const corrected={...original,name:'A corrected source name',reviewNote:'Updated provenance'};
  const result=mergeCollection([corrected],{edits:{[edit.id]:edit},bases:{[edit.id]:original}})[0];
  assert.equal(result.name,corrected.name);assert.equal(result.note,edit.note);assert.equal(result.reviewNote,corrected.reviewNote);
  const explicit={...edit,concentration:'Parfum',catalogueId:null};
  assert.equal(mergeCollection([corrected],{edits:{[edit.id]:explicit},bases:{[edit.id]:original}})[0].concentration,'Parfum');
});
test('old full-record edits are preserved and malformed stored records are ignored safely',()=>{
  const edit={...seed[0],note:'Legacy personal note'};
  assert.equal(mergeCollection(seed,{edits:{[edit.id]:edit}})[0].note,edit.note);
  const value=normaliseChanges({edits:{[edit.id]:{...edit,variantCandidates:{bad:true}}},removed:'not an array',added:[edit,edit,{id:'bad'}]});
  assert.deepEqual(value.edits,{});assert.deepEqual(value.removed,[]);assert.equal(value.added.length,1);
});
test('backup round trip preserves edits, removals, additions, bookmarks and manual day preferences',()=>{
  const changes=emptyChanges();changes.edits[seed[0].id]={...seed[0],note:'Personal note'};changes.bases[seed[0].id]=seed[0];changes.removed=[seed[1].id];changes.added=[{...seed[2],id:'local-backup-test',name:'My unlisted bottle',catalogueId:null}];
  const exported=makeBackup(changes,['tf-oud-wood'],prefs,new Date('2026-10-28T10:00:00Z'));
  const restored=parseBackup(JSON.stringify(exported));
  const records=mergeCollection(seed,restored.collection);
  assert.equal(records.length,seed.length);assert(!records.some(r=>r.id===seed[1].id));assert.equal(records[0].note,'Personal note');
  assert(records.some(r=>r.id==='local-backup-test'));assert.deepEqual(restored.saved,['tf-oud-wood']);assert.equal(restored.day.weather,'Warm');assert.equal(restored.day.occasion,'University');assert(!('snapshot' in restored.day));
  assert.deepEqual(backupSummary(restored,seed,catalogue),{records:seed.length,fragrances:seed.length,saved:1,wishlist:0,verdicts:0});
  const storage=memory();restoreBackup(storage,restored);assert.deepEqual(JSON.parse(storage.getItem(storageKeys.collection)),changes);
});
test('backup validation rejects wrong formats, malformed records, prototype keys and invalid cities',()=>{
  const valid=makeBackup(emptyChanges(),[],prefs);
  for(const text of ['{bad',JSON.stringify({version:99}),JSON.stringify({...valid,collection:{...valid.collection,added:[{id:'bad'}]}}),JSON.stringify({...valid,day:{location:{name:'Bad',latitude:1000,longitude:0}}}),JSON.stringify({...valid,saved:['x'.repeat(121)]}),'x'.repeat(10_000_001)])assert.throws(()=>parseBackup(text));
  const dangerous=JSON.stringify(valid).replace('"edits":{}','"edits":{"__proto__":{}}');assert.throws(()=>parseBackup(dangerous));
});
test('backup round trip preserves the wishlist and leaves it alone in older backups',()=>{
  const entry={id:'wish-test',catalogueId:'tf-oud-wood',brand:'Tom Ford',name:'Oud Wood',concentration:'Eau de Parfum',retailer:'',retailerUrl:'',size:'',price:100,priceObserved:'2026-11-29',priceNote:'',gap:'',priority:'top',targetPrice:80,note:'',priceHistory:[{retailer:'Test Retailer',url:'',sizeMl:50,price:100,currency:'GBP',observedAt:'2026-11-29',source:'feed'}]};
  const exported=makeBackup(emptyChanges(),[],prefs,new Date('2026-10-28T10:00:00Z'),undefined,[entry]);
  const restored=parseBackup(JSON.stringify(exported));
  assert.deepEqual(restored.wishlist,[entry]);
  assert.equal(backupSummary(restored,seed,catalogue).wishlist,1);
  const storage=memory();restoreBackup(storage,restored);assert.deepEqual(JSON.parse(storage.getItem(storageKeys.wishlist)),[entry]);
  const legacy=parseBackup(JSON.stringify(makeBackup(emptyChanges(),[],prefs)));
  assert.equal('wishlist' in legacy,false);
  const oldStorage=memory();oldStorage.setItem(storageKeys.wishlist,'[{"id":"wish-kept"}]');restoreBackup(oldStorage,legacy);assert.equal(oldStorage.getItem(storageKeys.wishlist),'[{"id":"wish-kept"}]');
  assert.throws(()=>parseBackup(JSON.stringify({...exported,wishlist:[{...entry,price:-1}]})));
  assert.throws(()=>parseBackup(JSON.stringify({...exported,wishlist:[entry,entry]})));
});
test('a failed restore rolls back earlier key writes instead of leaving half a backup',()=>{
  const storage=memory();for(const key of Object.values(storageKeys))storage.setItem(key,'old '+key);
  const before=new Map(storage.data),original=storage.setItem;let calls=0;
  storage.setItem=(key,value)=>{if(++calls===2)throw Error('Quota exceeded');return original(key,value);};
  assert.throws(()=>restoreBackup(storage,makeBackup(emptyChanges(),[],prefs)),/storage/);
  assert.deepEqual(storage.data,before);
});
test('a heavy fragrance is never labelled a strong match in heat or a quiet shared space',()=>{
  const strong={...catalogue.find(f=>f.id==='dior-sauvage-elixir'),weather:['Hot','Cold'],occasions:['Work','Date Night']};
  for(const context of [{weather:'Hot',occasion:'Date Night'},{weather:'Cold',occasion:'Work'}]){
    const result=rankFragrances([strong],context)[0];assert.equal(result.label,'Use with care');assert(result.caution);
  }
});
test('backup checksum rejects a damaged or edited file, older backups still restore',()=>{
  const exported=makeBackup(emptyChanges(),['tf-oud-wood'],prefs,new Date('2026-10-28T10:00:00Z'));
  assert.match(exported.checksum,/^[0-9a-f]{8}$/);
  assert.equal(parseBackup(JSON.stringify(exported)).saved[0],'tf-oud-wood');
  const edited={...exported,saved:['dior-sauvage']};
  assert.throws(()=>parseBackup(JSON.stringify(edited)),/checksum/);
  const legacy={...exported};delete legacy.checksum;
  assert.equal(parseBackup(JSON.stringify(legacy)).saved[0],'tf-oud-wood');
});
test('sync payload validation accepts a real payload and rejects malformed copies',async()=>{
  const {validSyncPayload,makeSyncPayload}=await import('../dist/storage.mjs');
  const {emptyJournal}=await import('../dist/journal.mjs');
  const good=makeSyncPayload([],['a'],emptyJournal(),[]);
  assert.equal(validSyncPayload(good),true);
  for(const bad of [null,[],{...good,version:2},{...good,records:[{id:'x'}]},{...good,saved:[1]},{...good,journal:null},{...good,wishlist:[{id:'w'}]}])
    assert.equal(validSyncPayload(bad),false,JSON.stringify(bad));
  // Junk price history is cleaned out of the payload, not synced raw,
  // and an oversized history arriving from an account copy is rejected.
  const item={id:'w1',catalogueId:null,brand:'B',name:'N',concentration:'',retailer:'',retailerUrl:'',size:'',price:null,priceObserved:'',priceNote:'',gap:'',priority:'normal',targetPrice:null,note:'',priceHistory:Array.from({length:1000},()=>({junk:1}))};
  const cleaned=makeSyncPayload([],[],emptyJournal(),[item]);
  assert.deepEqual(cleaned.wishlist[0].priceHistory,[]);
  assert.equal(validSyncPayload(cleaned),true);
  assert.equal(validSyncPayload({...good,wishlist:[item]}),false);
});

test('a backup never carries device coordinates, and always parses back',()=>{
  const devicePrefs={weatherMode:'live',locationMode:'device',
    location:{name:'Home',latitude:51.123,longitude:-0.123,accuracyM:12},
    weather:'Cool',occasion:'Work',note:''};
  const exported=makeBackup(emptyChanges(),['tf-oud-wood',42,null,'tf-oud-wood'],devicePrefs);
  assert.equal(exported.day.locationMode,'device');
  assert.equal(exported.day.location,undefined,'device coordinates stay on the device');
  assert(!JSON.stringify(exported).includes('51.123'));
  assert.deepEqual(exported.saved,['tf-oud-wood'],'unusable saved ids are dropped, not exported');
  const restored=parseBackup(JSON.stringify(exported));
  assert.equal(restored.day.location,undefined);
  // A chosen town still travels, with only its known fields.
  const town=makeBackup(emptyChanges(),[],{...devicePrefs,locationMode:'place',
    location:{name:'Leeds',country:'United Kingdom',admin1:'England',latitude:53.8,longitude:-1.55,timezone:'Europe/London',extra:'drop me'}});
  assert.equal(town.day.location.name,'Leeds');
  assert.equal(town.day.location.extra,undefined);
  // Mangled day preferences are rejected, not restored into the app.
  const valid=makeBackup(emptyChanges(),[],devicePrefs);
  for(const day of [{weather:123},{occasion:['Work']},{note:'x'.repeat(81)},
      {weatherMode:'hurricane'},{locationMode:'satellite'}]){
    const edited={...valid,day:{...valid.day,...day}};
    delete edited.checksum;
    assert.throws(()=>parseBackup(JSON.stringify(edited)),/day preferences/);
  }
});

test('stray record fields never reach a backup or the account copy',async()=>{
  const record={...seed[0],id:'stray-1',secretLocation:{lat:51.5,lon:-0.1},futureField:'x'};
  const backup=makeBackup({edits:{},bases:{},removed:[],added:[record]},[],prefs);
  assert.equal(backup.collection.added[0].secretLocation,undefined);
  assert.equal(backup.collection.added[0].futureField,undefined);
  assert.equal(backup.collection.added[0].name,record.name);
  const restored=parseBackup(JSON.stringify(backup));
  assert.equal(restored.collection.added[0].secretLocation,undefined);
  const {makeSyncPayload}=await import('../dist/storage.mjs');
  const {emptyJournal}=await import('../dist/journal.mjs');
  const payload=makeSyncPayload([record],[],emptyJournal(),[]);
  assert.equal(payload.records[0].secretLocation,undefined);
  assert.equal(payload.records[0].futureField,undefined);
});

test('stray journal and wishlist fields never reach a backup or sync', async () => {
  const journal = { version: 1, ratings: {}, strayTop: 'x', entries: [{
    id: 'e1', recordId: 'r1', catalogueId: null, name: 'X', brand: 'B',
    when: '2026-12-01T10:00:00', occasion: 'Casual', weather: 'Cool', note: '',
    secretLocation: { lat: 51.5 },
  }] };
  const item = { id: 'w1', catalogueId: null, brand: 'B', name: 'X', concentration: '',
    retailer: '', retailerUrl: '', size: '', price: 0, priceObserved: '', priceNote: '',
    gap: '', priority: 'normal', targetPrice: 0, note: '', secretField: 'yes' };
  const backup = makeBackup(emptyChanges(), [], prefs, new Date(), journal, [item], {});
  assert.equal(JSON.stringify(backup).includes('secret'), false);
  assert.equal(backup.journal.strayTop, undefined);
  assert.equal(backup.wishlist[0].price, null, 'a £0 placeholder is no price');
  assert.equal(backup.wishlist[0].targetPrice, null);
  const { makeSyncPayload, validSyncPayload } = await import('../dist/storage.mjs');
  const payload = makeSyncPayload([], [], journal, [item], {});
  assert.equal(JSON.stringify(payload).includes('secret'), false);
  assert.equal(validSyncPayload(payload), true);
});

test('an oversized collection exports a backup that still parses back', () => {
  const many = Array.from({ length: 5001 }, (_, i) => ({
    id: `r${i}`, name: 'X', brand: 'B', concentration: '',
    productType: 'fragrance', variantStatus: 'confirmed',
  }));
  const backup = makeBackup(
    { edits: {}, bases: {}, removed: many.map(r => r.id), added: many }, [], prefs);
  assert.equal(backup.collection.added.length, 5000);
  assert.equal(backup.collection.removed.length, 5000);
  assert.equal(parseBackup(JSON.stringify(backup)).collection.added.length, 5000);
});

test('demo bottles cannot crowd real ones out of the backup caps', () => {
  const demo = Array.from({ length: 5000 }, (_, i) => ({
    id: `demo-${i}`, name: 'Demo', brand: 'B', concentration: 'Eau de Parfum',
    productType: 'fragrance', variantStatus: 'confirmed', catalogueId: 'demo-x',
  }));
  const real = { id: 'real-1', name: 'Real', brand: 'B', concentration: 'Eau de Parfum',
    productType: 'fragrance', variantStatus: 'confirmed' };
  const changes = normaliseChanges({ edits: {}, bases: {}, removed: [], added: [...demo, real] });
  assert.deepEqual(changes.added.map(record => record.id), ['real-1']);
});

test('the sync payload this device builds always passes its own validator', async () => {
  const { validSyncPayload, makeSyncPayload } = await import('../dist/storage.mjs');
  const { emptyJournal } = await import('../dist/journal.mjs');
  const real = { id: 'real-1', name: 'Real', brand: 'B', concentration: 'Eau de Parfum',
    productType: 'fragrance', variantStatus: 'confirmed', secretLocation: 'home' };
  const payload = makeSyncPayload([real, real], ['a', 'a', 42], emptyJournal(), []);
  assert.equal(payload.records.length, 1);
  assert.deepEqual(payload.saved, ['a']);
  assert.equal('secretLocation' in payload.records[0], false);
  assert.equal(validSyncPayload(payload), true);
  assert.equal(validSyncPayload({ ...payload, secretTop: 1 }), false,
    'stray fields do not ride the account copy');
  assert.equal(validSyncPayload({ ...payload,
    records: [{ ...payload.records[0], secretLocation: 'home' }] }), false);
});

test('a malformed account copy is rejected, never thrown at the caller', async () => {
  const { validSyncPayload, makeSyncPayload } = await import('../dist/storage.mjs');
  const { emptyJournal } = await import('../dist/journal.mjs');
  const good = makeSyncPayload([], [], emptyJournal(), [], {});
  // A damaged server row (a string or object where a list belongs)
  // must read as invalid so sync can say so, not crash the check.
  for (const bad of [
    { ...good, records: 'abc' }, { ...good, records: {} },
    { ...good, wishlist: 'abc' }, { ...good, wishlist: {} },
    { ...good, journal: { version: 1, ratings: {}, entries: 'abc' } },
    { ...good, journal: { version: 1, ratings: {}, entries: {} } },
  ]) assert.equal(validSyncPayload(bad), false, JSON.stringify(bad));
});

test('a large own export parses back instead of failing its own size cap', () => {
  const record = i => ({ id: `r${i}`, name: `N${i}`, brand: 'B', concentration: 'EDP',
    productType: 'fragrance', variantStatus: 'confirmed', catalogueId: null,
    note: 'x'.repeat(3000) });
  const backup = makeBackup(
    { edits: {}, bases: {}, removed: [], added: Array.from({ length: 800 }, (_, i) => record(i)) },
    [], prefs, new Date(), undefined, [], {});
  const text = JSON.stringify(backup, null, 2);
  assert.ok(text.length > 2_000_000, 'fixture must exceed the old cap');
  assert.equal(parseBackup(text).collection.added.length, 800);
});

test('restore review discloses empty lists in the backup replace current ones', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /whatever ratings, wear history, wishlist and verdicts the backup carries — empty lists included/);
  assert.doesNotMatch(app, /summary\.wishlist\?' and wishlist'/);
});
