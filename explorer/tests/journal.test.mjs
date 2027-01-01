import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyJournal,logWear,normaliseJournal,validJournal,firstRating} from '../dist/journal.mjs';
import {rankFragrances} from '../dist/engine.mjs';
import {makeBackup,parseBackup,restoreBackup,storageKeys} from '../dist/storage.mjs';
const record={id:'test-record',catalogueId:'test-profile',name:'Test fragrance',brand:'Example',productType:'fragrance'};
test('wear logging records context, prevents same-day duplicates and permits another day',()=>{
  const first=logWear(emptyJournal(),record,{occasion:'Work',weather:'Cool'},new Date('2026-10-28T10:00:00Z'));
  assert(first.added);assert(validJournal(first.journal));
  assert(!logWear(first.journal,record,{},new Date('2026-10-28T11:00:00Z')).added);
  assert(logWear(first.journal,record,{},new Date('2026-10-29T11:00:00Z')).added);
  assert.throws(()=>logWear(emptyJournal(),{...record,productType:'aftershave'}));
});
test('compliments and sprays are optional wear details',()=>{
  const j=logWear(emptyJournal(),record,{occasion:'Work',weather:'Cool',compliments:3,sprays:4},new Date('2026-10-28T10:00:00Z')).journal;
  assert.equal(j.entries[0].compliments,3);
  assert.equal(j.entries[0].sprays,4);
  assert(validJournal(j));
  const legacy=logWear(emptyJournal(),record,{},new Date('2026-10-28T10:00:00Z')).journal;
  assert.equal(legacy.entries[0].compliments,undefined);
  assert.equal(legacy.entries[0].sprays,undefined);
  assert(validJournal(legacy));
  for(const bad of [{compliments:-1},{compliments:1000},{compliments:1.5},{sprays:-1},{sprays:1000},{sprays:'three'}])
    assert(!validJournal({...j,entries:[{...j.entries[0],...bad}]}));
});
test('journal validation rejects malformed dates, ratings and prototype keys',()=>{
  assert(!validJournal({...emptyJournal(),ratings:{x:6}}));
  assert(!validJournal({...emptyJournal(),ratings:JSON.parse('{"__proto__":5}')}));
  assert.deepEqual(normaliseJournal({entries:'bad'}),emptyJournal());
  const j=logWear(emptyJournal(),record,{},new Date()).journal;j.entries[0].when='not-a-date';assert(!validJournal(j));
});
test('rating and rotation adjust equally suitable choices without promoting a heavy gym scent',()=>{
  const base={id:'a',name:'A',weather:['Hot'],occasions:['Gym'],sillage:'Light',intensity:'Light',topNotes:[],middleNotes:[],baseNotes:[]};
  const b={...base,id:'b',name:'B'},heavy={...base,id:'heavy',sillage:'Very Strong',intensity:'Strong'};
  const ranked=rankFragrances([base,b,heavy],{weather:'Hot',occasion:'Gym',personal:{a:{rating:5,wornToday:true},b:{rating:4,daysSince:30},heavy:{rating:5,daysSince:null}}});
  assert.equal(ranked[0].f.id,'b');assert.equal(ranked.at(-1).f.id,'heavy');
  assert(ranked[0].personalReasons.length);assert(ranked.at(-1).caution);
});
test('backup round trip includes ratings and journal while legacy restores preserve them',()=>{
  const changes={edits:{},bases:{},removed:[],added:[]},j=logWear(emptyJournal(),record,{},new Date()).journal;j.ratings[record.id]=5;
  const backup=parseBackup(JSON.stringify(makeBackup(changes,[],{},new Date(),j)));assert.deepEqual(backup.journal,j);
  const data=new Map([[storageKeys.journal,JSON.stringify(j)]]),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const legacy={...backup,version:1};delete legacy.journal;delete legacy.checksum;restoreBackup(storage,parseBackup(JSON.stringify(legacy)));assert.deepEqual(JSON.parse(data.get(storageKeys.journal)),j);
});

import {checkInFor, updateWearDetails} from '../dist/journal.mjs';
import {wearInsights} from '../dist/insights.mjs';
test('longevity is an optional wear detail, validated like compliments',()=>{
  const j=logWear(emptyJournal(),record,{longevityHours:7.5},new Date('2026-10-28T10:00:00Z')).journal;
  assert.equal(j.entries[0].longevityHours,7.5);assert(validJournal(j));
  const legacy=logWear(emptyJournal(),record,{},new Date('2026-10-28T10:00:00Z')).journal;
  assert.equal(legacy.entries[0].longevityHours,undefined);assert(validJournal(legacy));
  for(const bad of [0,-1,49,'eight',NaN])
    assert(!validJournal({...j,entries:[{...j.entries[0],longevityHours:bad}]}));
});
test('evening check-in offers only today\'s wear with missing details',()=>{
  const now=new Date('2026-10-28T19:00:00Z');
  assert.equal(checkInFor(emptyJournal(),now),null);
  let j=logWear(emptyJournal(),record,{},new Date('2026-10-28T09:00:00Z')).journal;
  const offer=checkInFor(j,now);
  assert.equal(offer.entry.recordId,record.id);
  assert.deepEqual(offer.missing,['compliments','sprays','longevityHours']);
  j=updateWearDetails(j,offer.entry.id,{compliments:2,sprays:3,longevityHours:8});
  assert.equal(checkInFor(j,now),null);
  assert(validJournal(j));
  // Yesterday's incomplete wear is never chased.
  const old=logWear(emptyJournal(),record,{},new Date('2026-10-27T09:00:00Z')).journal;
  assert.equal(checkInFor(old,now),null);
});
test('check-in updates reject invalid values and can clear back to unrecorded',()=>{
  let j=logWear(emptyJournal(),record,{compliments:1},new Date('2026-10-28T09:00:00Z')).journal;
  const id=j.entries[0].id;
  assert.throws(()=>updateWearDetails(j,id,{compliments:-1}));
  assert.throws(()=>updateWearDetails(j,id,{longevityHours:100}));
  assert.throws(()=>updateWearDetails(j,'missing-id',{sprays:2}));
  j=updateWearDetails(j,id,{compliments:undefined});
  assert.equal(j.entries[0].compliments,undefined);
});
test('insights average longevity only over wears that recorded it',()=>{
  let j=logWear(emptyJournal(),record,{longevityHours:8},new Date('2026-10-27T09:00:00Z')).journal;
  j=logWear(j,record,{},new Date('2026-10-28T09:00:00Z')).journal;
  const ins=wearInsights(j,[record],{now:new Date('2026-10-28T20:00:00Z'),windowDays:30});
  assert.deepEqual(ins.longevity,{total:8,wearsWithData:1,perWear:8});
  const none=wearInsights(logWear(emptyJournal(),record,{},new Date()).journal,[record],{});
  assert.equal(none.longevity,null);
});

test('firstRating skips junk ids and never invents a rating',()=>{
  assert.equal(firstRating({a:9,b:4},['a','b']),4);
  assert.equal(firstRating({a:4.5,b:'5'},['a','b']),0);
  assert.equal(firstRating(null,[null,'a']),0);
  assert.equal(firstRating({a:5},['a']),5);
});

test('one damaged wear does not discard the whole journal', () => {
  const good = { id: 'e1', recordId: 'r1', catalogueId: null, name: 'X', brand: 'B',
    when: '2026-12-01T10:00:00', occasion: 'Casual', weather: 'Cool', note: '' };
  const journal = normaliseJournal({ version: 1,
    ratings: { r1: 5, junk: 9 },
    entries: [good, { id: 'bad' }, { ...good, secret: 'x' }] });
  assert.deepEqual(journal.ratings, { r1: 5 });
  assert.equal(journal.entries.length, 1);
  assert.equal(journal.entries[0].secret, undefined);
  assert.equal(validJournal(journal), true);
});

test('journal search covers fragrance notes and shorthand, as promised', () => {
  // The placeholder says "Bottle, brand or note", but the filter
  // only read the wearer's own note text: searching "bergamot"
  // found a wear only if they had typed the word themselves, and
  // "pdm layton" found nothing.
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /searchAliasText\(e\.brand,e\.name\)/);
  assert.match(app, /notesOf\(p\)/);
});

test('check-in never prompts for a demo wear and stands on junk shapes',()=>{
  const now=new Date('2027-01-01T20:00:00');
  const demo={version:1,ratings:{},entries:[{id:'d1',recordId:'demo-cat-a',catalogueId:'cat-a',
    name:'Alpha',brand:'Brand',when:'2027-01-01T09:00:00',occasion:'Work',weather:'Cold',note:''}]};
  assert.equal(checkInFor(demo,now),null);
  for(const junk of [{entries:'x'},{entries:{}},null,{}])
    assert.equal(checkInFor(junk,now),null);
});

test('a record with no stated product type logs as a fragrance',()=>{
  // Everywhere else an unstated type reads as fragrance; logging
  // was the one surface that refused it.
  const bare={id:'bare',catalogueId:null,name:'Bare',brand:'Brand'};
  assert.equal(logWear(emptyJournal(),bare,{},new Date('2027-01-01T09:00:00')).added,true);
});
