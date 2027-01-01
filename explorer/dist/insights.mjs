// Wear insights: pure, deterministic patterns from the journal and owned
// records. No DOM, storage or network — computed on device per render.
import {localDay,isRealDateTime,firstRating,calendarDays} from './journal.mjs';

const text=x=>typeof x==='string'?x.trim():'';
const countField=x=>Number.isInteger(x)&&x>=0&&x<=999;

// windowDays: 30, 90, or null for all time. Period figures (wears, days,
// bottles, most worn, occasion/weather, compliments, sprays) cover the
// window; streak, neglected favourites and never-worn use the full journal.
export function wearInsights(journal,records,{now=new Date(),windowDays=30,catalogue=[]}={}) {
  // Only a positive whole number of days, or null for all time: a
  // negative or NaN window would empty the period figures silently.
  if(windowDays!==null&&(!Number.isInteger(windowDays)||windowDays<1))windowDays=30;
  const entries=Array.isArray(journal?.entries)?journal.entries:[];
  const ratings=journal?.ratings&&typeof journal.ratings==='object'&&!Array.isArray(journal.ratings)?journal.ratings:{};
  const owned=(Array.isArray(records)?records:[]).filter(r=>r&&typeof r==='object'
    &&r.demo!==true&&!String(r.id||'').startsWith('demo-')
    &&(!r.productType||r.productType==='fragrance'));
  // A wear dated after today (clock change, imported backup) is not
  // evidence yet: it must not inflate the window, the streak or the
  // most-worn list. Later today still counts, for clock skew.
  const endOfToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  const valid=entries
    .map(e=>({e,t:Date.parse(e?.when)}))
    .filter(x=>x.e&&typeof x.e==='object'&&!String(x.e.recordId||'').startsWith('demo-')
      &&Number.isFinite(x.t)&&x.t<endOfToday&&isRealDateTime(x.e.when));
  // Calendar days, as the journal counts them: a 30-day window is
  // today and the 29 days before it, at any hour.
  const inWindow=windowDays==null?valid:valid.filter(({t})=>calendarDays(t,now)<windowDays);

  // One scent, one row: a wear logged against a bottle and a wear logged
  // against its catalogue profile are the same scent, not two.
  // A wear filed under a profile's old id is the same scent as one
  // filed under its current id, not a second most-worn row.
  // A current id wins over another profile's alias claiming it.
  const canonical=new Map();
  const aliasesById=new Map();
  const profiles=(Array.isArray(catalogue)?catalogue:[]).filter(profile=>profile?.id);
  for(const profile of profiles)
    for(const alias of Array.isArray(profile.aliases)?profile.aliases:[])
      if(alias){canonical.set(alias,profile.id);
        if(!aliasesById.has(profile.id))aliasesById.set(profile.id,[]);
        aliasesById.get(profile.id).push(alias);}
  for(const profile of profiles)canonical.set(profile.id,profile.id);
  const canon=id=>canonical.get(id)||id;
  const catalogueOfRecord=new Map(owned.filter(r=>r.id&&r.catalogueId)
    .map(r=>[r.id,canon(r.catalogueId)]));
  const byRecord=new Map();
  for(const {e,t} of inWindow){
    // Unlinked manual wears key on brand and name, as the calendar
    // does: the record id changes when a deleted bottle is re-added,
    // and that must not split one scent into two most-worn rows.
    const id=(e.catalogueId?canon(e.catalogueId):null)||catalogueOfRecord.get(e.recordId)
      ||(text(e.name)||text(e.brand)
        ?`${text(e.brand).toLowerCase()}|${text(e.name).toLowerCase()}`:e.recordId);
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
      if(!label||skip.some(value=>value.toLowerCase()===label.toLowerCase()))continue;
      // "Work" and "work" are one occasion, labelled as most often typed.
      const row=counts.get(label.toLowerCase())||{count:0,spellings:new Map()};
      row.count+=1;
      row.spellings.set(label,(row.spellings.get(label)||0)+1);
      counts.set(label.toLowerCase(),row);
    }
    return [...counts.values()].map(row=>({
      label:[...row.spellings].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0],
      count:row.count,
    })).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
  };

  // Zero compliments is a real observation; zero sprays or zero hours
  // is "not recorded" wearing a number, and must not drag the average.
  const average=(field,floor=0)=>{
    const usable=field==='longevityHours'
      ?v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=48
      :v=>countField(v)&&v>floor;
    const values=inWindow.map(({e})=>e[field]).filter(usable);
    if(!values.length)return null;
    const total=values.reduce((a,b)=>a+b,0);
    return {total,wearsWithData:values.length,perWear:total/values.length};
  };

  const lastWornById=new Map();
  for(const {e,t} of valid)
    for(const id of [e.recordId,e.catalogueId,e.catalogueId?canon(e.catalogueId):null])
      if(id)lastWornById.set(id,Math.max(lastWornById.get(id)||0,t));
  // A rating filed under the scent's old id is still its rating.
  const ratingOf=r=>firstRating(ratings,[r.id,canon(r.catalogueId),r.catalogueId,
    ...(aliasesById.get(canon(r.catalogueId))||[])]);
  const daysSinceOf=r=>{
    const last=Math.max(lastWornById.get(r.id)||0,
      lastWornById.get(canon(r.catalogueId))||0,lastWornById.get(r.catalogueId)||0);
    return last?Math.max(0,calendarDays(last,now)):null;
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
    compliments:average('compliments',-1),
    sprays:average('sprays'),
    longevity:average('longevityHours'),
    neglectedFavourites,
    neverWorn:{count:neverWornList.length,names:neverWornList.slice(0,5).map(r=>text(r.name))},
  };
}

