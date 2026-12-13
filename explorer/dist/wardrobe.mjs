// Wardrobe intelligence: rotation, compliment and coverage signals worked
// out on device from the wearer's own collection and journal. Pure and
// deterministic — no DOM, storage or network, and nothing here is stored:
// the signals are rebuilt from records that already exist, so backups and
// sync payloads are untouched. Demo wardrobe records and demo journal
// entries never count; the demo shelf is not your wardrobe.
import {localDay} from './journal.mjs';
import {isDemoId,isDemoRecord} from './demo-wardrobe.mjs';
import {occasionsOf} from './engine.mjs';

const DAY=86400000;
const text=x=>typeof x==='string'?x.trim():'';
const countField=x=>Number.isInteger(x)&&x>=0;
export const wardrobeOccasions=['Work','University','Casual','Date Night','Night Out','Formal','Gym','Outdoor','Home','Evening'];
export const wardrobeSeasons=['Spring','Summer','Autumn','Winter'];

const realRecords=records=>(Array.isArray(records)?records:[])
  .filter(r=>r&&typeof r==='object'&&!isDemoRecord(r)&&(!r.productType||r.productType==='fragrance'));
const realEntries=journal=>(Array.isArray(journal?.entries)?journal.entries:[])
  .filter(e=>e&&typeof e==='object'&&!isDemoId(e.recordId)&&Number.isFinite(Date.parse(e.when)));
const ratingsOf=journal=>journal?.ratings&&typeof journal.ratings==='object'&&!Array.isArray(journal.ratings)?journal.ratings:{};
const ratingValue=x=>Number.isInteger(x)&&x>=1&&x<=5?x:0;

// One row per owned bottle (duplicate records of one catalogue profile
// merge into a single row). `occasion` scopes the occasion-history fields
// to the plans being ranked for; without it they stay zeroed.
function rotationRows(records,journal,{now=new Date(),occasion=''}={}) {
  const owned=realRecords(records);
  const entries=realEntries(journal);
  const ratings=ratingsOf(journal);
  const nowMs=now.getTime();
  const byRecord=new Map();
  for(const e of entries){
    if(!byRecord.has(e.recordId))byRecord.set(e.recordId,[]);
    byRecord.get(e.recordId).push(e);
  }
  const wearsLast30Total=entries.filter(e=>nowMs-Date.parse(e.when)<30*DAY).length;
  const rows=new Map();
  for(const record of owned){
    const key=record.catalogueId||record.id;
    if(!key)continue;
    let row=rows.get(key);
    if(!row){
      row={recordId:record.id,catalogueId:record.catalogueId||null,
        name:text(record.name),brand:text(record.brand),rating:0,
        wears:0,wearsLast7:0,wearsLast30:0,lastWornAt:null,daysSince:null,
        wornToday:false,compliments:0,wearsWithComplimentData:0,complimentPerWear:null,
        occasionWears:0,occasionCompliments:0,shareLast30:0};
      rows.set(key,row);
    }
    row.rating=Math.max(row.rating,ratingValue(ratings[record.id]),ratingValue(ratings[record.catalogueId]));
    for(const e of byRecord.get(record.id)||[]){
      const t=Date.parse(e.when),age=nowMs-t;
      row.wears+=1;
      if(age<7*DAY)row.wearsLast7+=1;
      if(age<30*DAY)row.wearsLast30+=1;
      if(row.lastWornAt===null||t>row.lastWornAt)row.lastWornAt=t;
      if(localDay(e.when)===localDay(now))row.wornToday=true;
      if(countField(e.compliments)){
        row.compliments+=e.compliments;
        row.wearsWithComplimentData+=1;
      }
      if(occasion&&text(e.occasion)===occasion){
        row.occasionWears+=1;
        if(countField(e.compliments))row.occasionCompliments+=e.compliments;
      }
    }
  }
  for(const row of rows.values()){
    row.daysSince=row.lastWornAt===null?null:Math.max(0,Math.floor((nowMs-row.lastWornAt)/DAY));
    row.complimentPerWear=row.wearsWithComplimentData
      ?Math.round(row.compliments/row.wearsWithComplimentData*100)/100:null;
    row.shareLast30=wearsLast30Total?Math.round(row.wearsLast30/wearsLast30Total*1000)/1000:0;
  }
  return [...rows.values()];
}

// The per-profile signals the daily pick ranks with, keyed by catalogue id
// (the shape engine.mjs reads as `personal`). Bottles without a catalogue
// profile cannot be picked, so they are not keyed here.
export function rotationProfiles(records,journal,{now=new Date(),occasion=''}={}) {
  const result={};
  for(const row of rotationRows(records,journal,{now,occasion})){
    if(!row.catalogueId)continue;
    result[row.catalogueId]={
      rating:row.rating,wornToday:row.wornToday,daysSince:row.daysSince,
      wears:row.wears,wearsLast7:row.wearsLast7,wearsLast30:row.wearsLast30,
      compliments:row.compliments,wearsWithComplimentData:row.wearsWithComplimentData,
      complimentPerWear:row.complimentPerWear,
      occasionWears:row.occasionWears,occasionCompliments:row.occasionCompliments,
    };
  }
  return result;
}

// The shelf-level picture for Journal insights: which bottles are due a
// turn, which are being overplayed, which draw compliments, and where the
// shelf has no answer at all. `profiles` are the owned catalogue profiles
// (for occasion/season coverage); anything not owned is ignored, so a
// caller passing the whole catalogue cannot inflate coverage.
export function wardrobeRotation(records,journal,{now=new Date(),profiles=[]}={}) {
  const rows=rotationRows(records,journal,{now});
  const byName=(a,b)=>a.name.localeCompare(b.name)||a.brand.localeCompare(b.brand);

  const dueNext=rows
    .filter(r=>!r.wornToday&&(r.daysSince===null||r.daysSince>=21))
    .sort((a,b)=>b.rating-a.rating
      ||(b.daysSince??Infinity)-(a.daysSince??Infinity)||byName(a,b))
    .slice(0,5)
    .map(r=>({...r,reason:r.daysSince===null
      ?(r.rating>=4?`Rated ${r.rating}★ and never worn yet`:'Never worn yet')
      :`Not worn in ${r.daysSince} days${r.rating>=4?` · rated ${r.rating}★`:''}`}));

  const overplayed=rows
    .filter(r=>r.wearsLast7>=3||(r.wearsLast30>=6&&r.shareLast30>=0.5))
    .sort((a,b)=>b.wearsLast7-a.wearsLast7||b.wearsLast30-a.wearsLast30||byName(a,b))
    .slice(0,3)
    .map(r=>({...r,reason:r.wearsLast7>=3
      ?`Worn ${r.wearsLast7} times in the last week`
      :`${r.wearsLast30} of your last month's wears`}));

  // Two recorded wears minimum: one complimented outing is an anecdote,
  // a rate over several wears is a signal worth ranking on.
  const complimentLeaders=rows
    .filter(r=>r.wearsWithComplimentData>=2&&r.compliments>0)
    .sort((a,b)=>b.complimentPerWear-a.complimentPerWear
      ||b.compliments-a.compliments||byName(a,b))
    .slice(0,3);

  const ownedIds=new Set(rows.map(r=>r.catalogueId).filter(Boolean));
  const shelf=(Array.isArray(profiles)?profiles:[])
    .filter(p=>p&&ownedIds.has(p.id));
  const occasionCounts=wardrobeOccasions.map(label=>({
    label,count:shelf.filter(p=>occasionsOf(p).includes(label)).length,
  }));
  const seasonCounts=wardrobeSeasons.map(label=>({
    label,count:shelf.filter(p=>Array.isArray(p.seasons)&&p.seasons.includes(label)).length,
  }));
  const thinAt=shelf.length?Math.max(1,Math.ceil(shelf.length/6)):0;

  return {
    bottles:rows.length,
    wornLast30:rows.filter(r=>r.wearsLast30>0).length,
    dueNext,overplayed,complimentLeaders,
    coverage:shelf.length?{
      shelf:shelf.length,
      occasions:occasionCounts,
      uncoveredOccasions:occasionCounts.filter(o=>o.count===0).map(o=>o.label),
      seasons:seasonCounts,
      thinSeasons:seasonCounts.filter(s=>s.count<thinAt).map(s=>s.label),
    }:null,
  };
}
