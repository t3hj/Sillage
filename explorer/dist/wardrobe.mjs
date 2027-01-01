import {localDay,isRealDateTime} from './journal.mjs';
import {isDemoId,isDemoRecord} from './demo-wardrobe.mjs';
import {noteKey,notesOf,occasionsOf,familyLabel} from './engine.mjs';

const DAY=86400000;
const text=x=>typeof x==='string'?x.trim():'';
const countField=x=>Number.isInteger(x)&&x>=0&&x<=999;
export const wardrobeOccasions=['Work','University','Casual','Date Night','Night Out','Formal','Gym','Outdoor','Home','Evening'];
export const wardrobeSeasons=['Spring','Summer','Autumn','Winter'];

const realRecords=records=>(Array.isArray(records)?records:[])
  .filter(r=>r&&typeof r==='object'&&!isDemoRecord(r)&&(!r.productType||r.productType==='fragrance'));
// Wears dated after today are not evidence yet (see insights.mjs);
// later today still counts, for clock skew.
const realEntries=(journal,now=new Date())=>{
  const endOfToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  return (Array.isArray(journal?.entries)?journal.entries:[])
    .filter(e=>e&&typeof e==='object'&&!isDemoId(e.recordId)
      &&isRealDateTime(e.when)&&Date.parse(e.when)<endOfToday);
};
const ratingsOf=journal=>journal?.ratings&&typeof journal.ratings==='object'&&!Array.isArray(journal.ratings)?journal.ratings:{};
const ratingValue=x=>Number.isInteger(x)&&x>=1&&x<=5?x:0;

function rotationRows(records,journal,{now=new Date(),occasion='',catalogue=[],profiles=[]}={}) {
  const canonical=new Map();
  const aliasesById=new Map();
  const known=[...(Array.isArray(catalogue)?catalogue:[]),
      ...(Array.isArray(profiles)?profiles:[])].filter(profile=>profile?.id);
  for(const profile of known)
    for(const alias of Array.isArray(profile.aliases)?profile.aliases:[])
      if(alias){canonical.set(alias,profile.id);
        if(!aliasesById.has(profile.id))aliasesById.set(profile.id,[]);
        if(!aliasesById.get(profile.id).includes(alias))aliasesById.get(profile.id).push(alias);}
  // A current id wins over another profile's alias claiming it.
  for(const profile of known)canonical.set(profile.id,profile.id);
  const canon=id=>canonical.get(id)||id;
  const owned=realRecords(records);
  const entries=realEntries(journal,now);
  const ratings=ratingsOf(journal);
  const nowMs=now.getTime();
  const byRecord=new Map();
  for(const e of entries){
    if(!byRecord.has(e.recordId))byRecord.set(e.recordId,[]);
    byRecord.get(e.recordId).push(e);
  }
  const rows=new Map();
  const rowByRecord=new Map();
  for(const record of owned){
    const key=canon(record.catalogueId)||record.id;
    if(!key)continue;
    let row=rows.get(key);
    if(!row){
      row={recordId:record.id,catalogueId:canon(record.catalogueId)||null,
        name:text(record.name),brand:text(record.brand),rating:0,
        wears:0,wearsLast7:0,wearsLast30:0,lastWornAt:null,daysSince:null,
        wornToday:false,compliments:0,wearsWithComplimentData:0,complimentPerWear:null,
        occasionWears:0,occasionCompliments:0,shareLast30:0,records:0,wornRecords:0,wornRecords30:0,ratingIds:[]};
      rows.set(key,row);
    }
    // Rows merge bottles of one scent; headlines still count bottles.
    row.records+=1;
    rowByRecord.set(record.id,row);
    if((byRecord.get(record.id)||[]).length)row.wornRecords+=1;
    if((byRecord.get(record.id)||[]).some(e=>nowMs-Date.parse(e.when)<30*DAY))row.wornRecords30+=1;
    row.ratingIds.push(record.id);
  }
  // First valid rating wins, as everywhere else: taking the maximum
  // across a scent's ids let a stale 5 under an old id hide the
  // wearer's 1-star call on the bottle in front of them.
  for(const row of rows.values()){
    const ids=[...row.ratingIds,row.catalogueId,
      ...(aliasesById.get(row.catalogueId)||[])];
    row.rating=ids.map(id=>ratingValue(ratings[id])).find(value=>value>0)||0;
    delete row.ratingIds;
  }
  // A wear belongs to the scent, not only to the bottle record:
  // delete and re-add it and rotation must not call it never worn.
  // Wears of a scent no longer owned stay out.
  for(const e of entries){
    const row=rowByRecord.get(e.recordId)
      ||(e.catalogueId?rows.get(canon(e.catalogueId)):undefined);
    if(!row)continue;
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
    if(occasion&&text(e.occasion).toLowerCase()===text(occasion).toLowerCase()){
      row.occasionWears+=1;
      if(countField(e.compliments))row.occasionCompliments+=e.compliments;
    }
  }
  // The share is of wears of bottles still owned: wears logged
  // against a since-deleted bottle must not dilute it, or a scent
  // worn for every owned wear last month reads as a minority.
  const wearsLast30Total=[...rows.values()].reduce((sum,row)=>sum+row.wearsLast30,0);
  for(const row of rows.values()){
    // A re-added bottle inherits the scent's wears (above); the
    // headline counts one such bottle, not every size.
    if(row.wearsLast30)row.wornRecords30=Math.min(row.records,Math.max(row.wornRecords30,1));
    if(row.wears)row.wornRecords=Math.min(row.records,Math.max(row.wornRecords,1));
    row.daysSince=row.lastWornAt===null?null:Math.max(0,Math.floor((nowMs-row.lastWornAt)/DAY));
    row.complimentPerWear=row.wearsWithComplimentData
      ?Math.round(row.compliments/row.wearsWithComplimentData*100)/100:null;
    row.shareLast30=wearsLast30Total?Math.round(row.wearsLast30/wearsLast30Total*1000)/1000:0;
  }
  return [...rows.values()];
}

export function rotationProfiles(records,journal,{now=new Date(),occasion='',catalogue=[]}={}) {
  const result={};
  for(const row of rotationRows(records,journal,{now,occasion,catalogue})){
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

export function wardrobeRotation(records,journal,{now=new Date(),profiles=[]}={}) {
  const rows=rotationRows(records,journal,{now,profiles});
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
    bottles:rows.reduce((sum,r)=>sum+r.records,0),
    wornLast30:rows.reduce((sum,r)=>sum+r.wornRecords30,0),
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


export function shelfBalance(records,journal,{now=new Date(),profiles=[]}={}) {
  const rows=rotationRows(records,journal,{now,profiles});
  const rowById=new Map(rows.filter(r=>r.catalogueId).map(r=>[r.catalogueId,r]));
  const seen=new Set();
  const shelf=[];
  for(const profile of Array.isArray(profiles)?profiles:[]){
    if(!profile||typeof profile!=='object'||!rowById.has(profile.id)||seen.has(profile.id))continue;
    seen.add(profile.id);
    const row=rowById.get(profile.id);
    const occasions=occasionsOf({occasions:Array.isArray(profile.occasions)?profile.occasions:[]})
      .filter(label=>wardrobeOccasions.includes(label));
    const seasons=wardrobeSeasons.filter(label=>
      Array.isArray(profile.seasons)&&profile.seasons.includes(label));
    const notes=new Map();
    for(const note of notesOf({
      topNotes:Array.isArray(profile.topNotes)?profile.topNotes:[],
      middleNotes:Array.isArray(profile.middleNotes)?profile.middleNotes:[],
      baseNotes:Array.isArray(profile.baseNotes)?profile.baseNotes:[],
    })){
      const label=text(note),key=noteKey(label);
      if(label&&key&&!notes.has(key))notes.set(key,label);
    }
    shelf.push({...row,family:familyLabel(text(profile.family)),occasions,seasons,notes,
      versatility:occasions.length+seasons.length});
  }
  const byName=(a,b)=>a.name.localeCompare(b.name)||a.brand.localeCompare(b.brand);
  const bottleCount=rows.reduce((sum,r)=>sum+r.records,0);
  const linkedRecords=rows.filter(r=>r.catalogueId&&seen.has(r.catalogueId))
    .reduce((sum,r)=>sum+r.records,0);
  const base={shelf:shelf.length,bottles:bottleCount,linkedBottles:linkedRecords,
    unlinked:Math.max(0,bottleCount-linkedRecords)};
  if(shelf.length<2)return {...base,hasData:false,workhorses:[],
    soleCover:[],closeNeighbours:[],topFamily:null};

  const workhorses=[...shelf]
    .filter(r=>r.occasions.length>=4)
    .sort((a,b)=>b.versatility-a.versatility||b.wears-a.wears||b.rating-a.rating||byName(a,b))
    .slice(0,3)
    .map(r=>({recordId:r.recordId,name:r.name,brand:r.brand,
      occasions:r.occasions.length,seasons:r.seasons.length,wears:r.wears,
      reason:`Listed for ${r.occasions.length} of ${wardrobeOccasions.length} occasions and ${r.seasons.length} of ${wardrobeSeasons.length} seasons${r.wears?` · worn ${r.wears} ${r.wears===1?'time':'times'}`:' · not worn yet'}`}));

  const soleCover=[];
  for(const [kind,labels,of] of [['occasion',wardrobeOccasions,r=>r.occasions],
      ['season',wardrobeSeasons,r=>r.seasons]])
    for(const label of labels){
      const covering=shelf.filter(r=>of(r).includes(label));
      if(covering.length===1){
        const [only]=covering;
        soleCover.push({kind,label,recordId:only.recordId,name:only.name,brand:only.brand});
      }
    }

  // Close neighbours via an inverted index, not every pair: a
  // 300-bottle shelf is ~45,000 pairs and the journal render paid
  // ~85ms for them. Only pairs sharing at least two notes can pass
  // either threshold, so count shared notes per pair from the note
  // lists and evaluate just those.
  const byNote=new Map();
  shelf.forEach((row,i)=>{for(const key of row.notes.keys()){
    if(!byNote.has(key))byNote.set(key,[]);
    byNote.get(key).push(i);
  }});
  const pairShared=new Map();
  for(const indices of byNote.values())
    for(let x=0;x<indices.length;x++)for(let y=x+1;y<indices.length;y++){
      const key=indices[x]*shelf.length+indices[y];
      pairShared.set(key,(pairShared.get(key)||0)+1);
    }
  const closeNeighbours=[];
  for(const [key,sharedCount] of pairShared){
    if(sharedCount<2)continue;
    const a=shelf[Math.floor(key/shelf.length)],b=shelf[key%shelf.length];
    const union=a.notes.size+b.notes.size-sharedCount;
    const overlap=union?sharedCount/union:0;
    const sameFamily=!!a.family&&a.family===b.family;
    if(!(sharedCount>=3&&overlap>=0.35)&&!(sameFamily&&sharedCount>=2&&overlap>=0.5))continue;
    const shared=[...a.notes].filter(([k])=>b.notes.has(k)).map(([,label])=>label);
    closeNeighbours.push({
      a:{recordId:a.recordId,name:a.name,brand:a.brand},
      b:{recordId:b.recordId,name:b.name,brand:b.brand},
      sharedNotes:shared.slice(0,4),sharedCount,
      overlap:Math.round(overlap*100)/100,family:sameFamily?a.family:'',
    });
  }
  closeNeighbours.sort((x,y)=>y.overlap-x.overlap||y.sharedCount-x.sharedCount
    ||x.a.name.localeCompare(y.a.name)||x.b.name.localeCompare(y.b.name));

  // Bottles, not distinct scents: two sizes of one woody scent are
  // two woody bottles on the shelf, and the headline says bottles.
  const families=new Map();
  for(const r of shelf)if(r.family)families.set(r.family,(families.get(r.family)||0)+r.records);
  const rankedFamilies=[...families].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const [topLabel,topCount]=rankedFamilies[0]||['',0];
  const tied=rankedFamilies.length>1&&rankedFamilies[1][1]===topCount;
  const topFamily=!tied&&topCount>=3&&linkedRecords&&topCount/linkedRecords>=0.4
    ?{label:topLabel,count:topCount,share:Math.round(topCount/linkedRecords*100)/100}:null;

  return {...base,hasData:true,workhorses,soleCover:soleCover.slice(0,6),
    closeNeighbours:closeNeighbours.slice(0,3),topFamily};
}

// Journal headline, counted as rotation/insights count: real wears
// only, re-added bottles inherit wears and rating.
export function journalHeadline(records,journal,{now=new Date(),catalogue=[]}={}) {
  const rows=rotationRows(records,journal,{now,catalogue});
  const bottles=rows.reduce((sum,row)=>sum+row.records,0);
  const bottlesWorn=rows.reduce((sum,row)=>sum+row.wornRecords,0);
  return {
    wears:realEntries(journal,now).length,
    bottles,bottlesWorn,notWorn:bottles-bottlesWorn,
    rated45:rows.reduce((sum,row)=>sum+(row.rating>=4?row.records:0),0),
  };
}
