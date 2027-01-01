import {createRecordId} from './collection.mjs';
export const emptyJournal=()=>({version:1,ratings:{},entries:[]});
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const safeKey=x=>typeof x==='string'&&x.length>0&&x.length<=120&&!['__proto__','constructor','prototype'].includes(x);
const text=(x,max)=>typeof x==='string'&&x.length<=max;
const countField=x=>x===undefined||(Number.isInteger(x)&&x>=0&&x<=999);
// How long the scent lasted on skin, in hours, as the wearer judged it.
// Optional like compliments/sprays: absent means "not recorded", never 0.
const longevityField=x=>x===undefined||(typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=48);
// Whole calendar days from one moment to another: a wear logged late
// yesterday is one day since this morning, not zero.
const daySerial=value=>{const d=new Date(value);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5;};
export const calendarDays=(from,to=new Date())=>daySerial(to)-daySerial(from);
export const localDay=(value=new Date())=>{const d=new Date(value);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
// Date.parse rolls 31 February to 3 March: statistics exclude wears
// whose stated date does not exist; the entry itself is kept.
export const isRealDateTime=value=>{
  const m=typeof value==='string'&&/^(\d{4})-(\d{2})-(\d{2})T/.exec(value);
  if(!m||!Number.isFinite(Date.parse(value)))return false;
  const year=+m[1],month=+m[2],day=+m[3];
  return month>=1&&month<=12&&day>=1&&day<=new Date(Date.UTC(year,month,0)).getUTCDate();
};
export function validWear(x){return plain(x)&&safeKey(x.id)&&safeKey(x.recordId)&&(x.catalogueId===null||safeKey(x.catalogueId))&&text(x.name,120)&&x.name.trim()&&text(x.brand,120)&&text(x.when,40)&&/^\d{4}-\d\d-\d\dT/.test(x.when)&&Number.isFinite(Date.parse(x.when))&&text(x.occasion,80)&&text(x.weather,80)&&text(x.note,3000)&&countField(x.compliments)&&countField(x.sprays)&&longevityField(x.longevityHours);}
export function validJournal(x){return plain(x)&&x.version===1&&plain(x.ratings)&&Object.keys(x.ratings).length<=5000&&Object.entries(x.ratings).every(([id,rating])=>safeKey(id)&&Number.isInteger(rating)&&rating>=1&&rating<=5)&&Array.isArray(x.entries)&&x.entries.length<=10000&&x.entries.every(validWear)&&new Set(x.entries.map(e=>e.id)).size===x.entries.length;}
// Whitelisted like records and day preferences: a stray field an
// imported file attached to a wear must not ride backups or sync.
const wearFields=['id','recordId','catalogueId','name','brand','when','occasion','weather','note','compliments','sprays','longevityHours'];
export function normaliseJournal(x){
  if(!plain(x)||x.version!==1)return emptyJournal();
  // Salvage, do not wipe: one damaged wear or junk rating must not
  // discard the whole journal on load. Strictness lives in
  // validJournal, which backup and sync validation still use.
  const ratings={};
  if(plain(x.ratings))for(const [id,rating] of Object.entries(x.ratings)){
    if(safeKey(id)&&Number.isInteger(rating)&&rating>=1&&rating<=5)ratings[id]=rating;
    if(Object.keys(ratings).length>=5000)break;
  }
  const seen=new Set(),entries=[];
  for(const e of Array.isArray(x.entries)?x.entries:[]){
    if(!validWear(e)||seen.has(e.id))continue;
    seen.add(e.id);
    entries.push(Object.fromEntries(wearFields.filter(f=>e[f]!==undefined).map(f=>[f,e[f]])));
    if(entries.length>=10000)break;
  }
  return {version:1,ratings,entries};
}
export function logWear(journal,record,context={},now=new Date()) {
  if(journal.entries.length>=10000)throw Error('Export a backup and remove older wears before adding more.');
  if(record.productType&&record.productType!=='fragrance')throw Error('Wear logging is for fragrances.');
  if(journal.entries.some(e=>e.recordId===record.id&&localDay(e.when)===localDay(now)))return {journal,added:false};
  const entry={id:createRecordId(),recordId:record.id,catalogueId:record.catalogueId||null,name:record.name,brand:record.brand,when:now.toISOString(),occasion:context.occasion||'Casual',weather:context.weather||'Not recorded',note:''};
  if(countField(context.compliments)&&context.compliments!==undefined) entry.compliments=context.compliments;
  if(countField(context.sprays)&&context.sprays!==undefined) entry.sprays=context.sprays;
  if(longevityField(context.longevityHours)&&context.longevityHours!==undefined) entry.longevityHours=context.longevityHours;
  if(!validWear(entry))throw Error('This wear could not be saved.');
  return {journal:{...journal,entries:[entry,...journal.entries]},added:true};
}
// Evening check-in: today's wear(s) still missing optional details.
// Pure and dismissible by the caller — Sillage offers, never nags. A
// wear with every detail recorded, or no wear today, needs no check-in.
export function checkInFor(journal,now=new Date()) {
  const today=localDay(now);
  const missingOf=e=>['compliments','sprays','longevityHours'].filter(f=>e[f]===undefined);
  const entry=(Array.isArray(journal?.entries)?journal.entries:[]).find(e=>e&&!String(e.recordId||'').startsWith('demo-')&&isRealDateTime(e.when)&&localDay(e.when)===today&&missingOf(e).length);
  return entry?{entry,missing:missingOf(entry)}:null;
}
// Apply check-in details to one wear. Undefined clears a field back to
// "not recorded"; invalid values are rejected, never stored.
export function updateWearDetails(journal,entryId,details={}) {
  const entry=journal.entries.find(e=>e.id===entryId);
  if(!entry)throw Error('This wear could not be found.');
  const updated={...entry};
  for(const field of ['compliments','sprays']) {
    if(!(field in details))continue;
    if(details[field]===undefined)delete updated[field];
    else if(countField(details[field]))updated[field]=details[field];
    else throw Error('Compliments and sprays must be whole numbers between 0 and 999.');
  }
  if('longevityHours' in details) {
    if(details.longevityHours===undefined)delete updated.longevityHours;
    else if(longevityField(details.longevityHours))updated.longevityHours=details.longevityHours;
    else throw Error('Longevity must be between 0 and 48 hours.');
  }
  if(!validWear(updated))throw Error('This wear could not be saved.');
  return {...journal,entries:journal.entries.map(e=>e.id===entryId?updated:e)};
}

// First real 1-5 rating among a scent's ids; junk under one id must
// not hide a real rating under another. 0 means not rated.
export function firstRating(ratings,ids){
  for(const id of ids||[]){
    const rating=id?ratings?.[id]:undefined;
    if(Number.isInteger(rating)&&rating>=1&&rating<=5)return rating;
  }
  return 0;
}
