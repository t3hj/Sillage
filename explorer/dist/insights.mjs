// Wear insights: pure, deterministic patterns from the journal and owned
// records. No DOM, storage or network — computed on device per render.
import {localDay} from './journal.mjs';

const DAY=86400000;
const text=x=>typeof x==='string'?x.trim():'';
const countField=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;

// windowDays: 30, 90, or null for all time. Period figures (wears, days,
// bottles, most worn, occasion/weather, compliments, sprays) cover the
// window; streak, neglected favourites and never-worn use the full journal.
export function wearInsights(journal,records,{now=new Date(),windowDays=30}={}) {
  const entries=Array.isArray(journal?.entries)?journal.entries:[];
  const ratings=journal?.ratings&&typeof journal.ratings==='object'&&!Array.isArray(journal.ratings)?journal.ratings:{};
  const owned=(Array.isArray(records)?records:[]).filter(r=>r&&typeof r==='object'&&(!r.productType||r.productType==='fragrance'));
  const valid=entries
    .map(e=>({e,t:Date.parse(e?.when)}))
    .filter(x=>x.e&&typeof x.e==='object'&&Number.isFinite(x.t));
  const cutoff=windowDays==null?null:now.getTime()-windowDays*DAY;
  const inWindow=cutoff==null?valid:valid.filter(({t})=>t>=cutoff);

  const byRecord=new Map();
  for(const {e,t} of inWindow){
    const id=e.recordId??e.catalogueId??e.name;
    const cur=byRecord.get(id)||{recordId:e.recordId??null,name:text(e.name),brand:text(e.brand),count:0,lastWorn:0};
    cur.count+=1;cur.lastWorn=Math.max(cur.lastWorn,t);
    if(!cur.name)cur.name=text(e.name);
    if(!cur.brand)cur.brand=text(e.brand);
    byRecord.set(id,cur);
  }

  const days=new Set(valid.map(({t})=>localDay(new Date(t))));
  let streak=0;
  const cursor=new Date(now);
  if(!days.has(localDay(cursor)))cursor.setDate(cursor.getDate()-1);
  while(days.has(localDay(cursor))){streak+=1;cursor.setDate(cursor.getDate()-1);}

  const tally=(key,skip=[])=>{
    const counts=new Map();
    for(const {e} of inWindow){
      const label=text(e[key]);
      if(!label||skip.includes(label))continue;
      counts.set(label,(counts.get(label)||0)+1);
    }
    return [...counts].map(([label,count])=>({label,count}))
      .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
  };

  const average=field=>{
    const values=inWindow.map(({e})=>e[field]).filter(countField);
    if(!values.length)return null;
    const total=values.reduce((a,b)=>a+b,0);
    return {total,wearsWithData:values.length,perWear:total/values.length};
  };

  const lastWornById=new Map();
  for(const {e,t} of valid)
    for(const id of [e.recordId,e.catalogueId])
      if(id)lastWornById.set(id,Math.max(lastWornById.get(id)||0,t));
  const ratingOf=r=>{
    const rating=ratings[r.id]??ratings[r.catalogueId];
    return Number.isInteger(rating)&&rating>=1&&rating<=5?rating:0;
  };
  const daysSinceOf=r=>{
    const last=Math.max(lastWornById.get(r.id)||0,lastWornById.get(r.catalogueId)||0);
    return last?Math.max(0,Math.floor((now.getTime()-last)/DAY)):null;
  };
  const neglectedFavourites=owned
    .map(r=>({recordId:r.id,name:text(r.name),brand:text(r.brand),rating:ratingOf(r),daysSince:daysSinceOf(r)}))
    .filter(r=>r.rating>=4&&(r.daysSince===null||r.daysSince>=30))
    .sort((a,b)=>b.rating-a.rating||(b.daysSince??Infinity)-(a.daysSince??Infinity)||a.name.localeCompare(b.name))
    .slice(0,5);
  const neverWornList=owned.filter(r=>daysSinceOf(r)===null);

  return {
    windowDays:windowDays??null,
    totalWears:valid.length,
    wearsInWindow:inWindow.length,
    daysWithScent:new Set(inWindow.map(({t})=>localDay(new Date(t)))).size,
    distinctScents:byRecord.size,
    currentStreakDays:streak,
    lastWearAt:valid.length?Math.max(...valid.map(({t})=>t)):null,
    mostWorn:[...byRecord.values()]
      .sort((a,b)=>b.count-a.count||b.lastWorn-a.lastWorn||a.name.localeCompare(b.name))
      .slice(0,5),
    byOccasion:tally('occasion'),
    byWeather:tally('weather',['Not recorded']),
    compliments:average('compliments'),
    sprays:average('sprays'),
    longevity:average('longevityHours'),
    neglectedFavourites,
    neverWorn:{count:neverWornList.length,names:neverWornList.slice(0,5).map(r=>text(r.name))},
  };
}

// Your own evidence for one scent, from your journal alone. Community
// longevity votes average strangers on other skin; this is what the
// scent did on you, with the sample size always attached so one wear
// never reads as a settled verdict. Null when you have not worn it.
export function personalWearSummary(journal,{catalogueId='',aliases=[],recordId=''}={}) {
  const ids=new Set([catalogueId,...(Array.isArray(aliases)?aliases:[])].filter(Boolean));
  if(!ids.size&&!recordId)return null;
  const entries=(Array.isArray(journal?.entries)?journal.entries:[])
    .filter(e=>e&&typeof e==='object'&&Number.isFinite(Date.parse(e.when))
      &&((recordId&&e.recordId===recordId)||ids.has(e.catalogueId)));
  if(!entries.length)return null;
  const mean=field=>{
    const values=entries.map(e=>e[field]).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
    return values.length?{average:Math.round(values.reduce((a,b)=>a+b,0)/values.length*10)/10,
      wearsWithData:values.length}:null;
  };
  const occasions=new Map();
  for(const e of entries){const label=text(e.occasion);if(label)occasions.set(label,(occasions.get(label)||0)+1);}
  return {
    wears:entries.length,
    lastWornAt:Math.max(...entries.map(e=>Date.parse(e.when))),
    longevityHours:mean('longevityHours'),
    complimentsPerWear:mean('compliments'),
    sprays:mean('sprays'),
    topOccasion:[...occasions].map(([label,count])=>({label,count}))
      .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label))[0]||null,
  };
}
