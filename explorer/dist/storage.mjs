import {emptyJournal,normaliseJournal,validJournal} from './journal.mjs';
import {validRecord,cleanRecord,mergeCollection} from './collection.mjs';
import {validWishlistItem,normaliseWishlist,PRICE_HISTORY_CAP} from './wishlist.mjs';
import {findProfile} from './engine.mjs';
import {validLocation} from './weather.mjs';
import {withoutDemoChanges,withoutDemoJournal,withoutDemoRecords,isDemoRecord,isDemoId} from './demo-wardrobe.mjs';
import {validVerdicts,normaliseVerdicts} from './verdicts.mjs';

export const storageKeys={collection:'sillage-collection-v1',saved:'sillage-explorer-saved-v1',day:'sillage-day-v1',journal:'sillage-journal-v1',wishlist:'sillage-wishlist-v1',verdicts:'sillage-verdicts-v1'};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
const ids=value=>Array.isArray(value)&&value.length<=5000&&value.every(x=>typeof x==='string'&&x.length>0&&x.length<=120);
export function emptyChanges(){return {edits:{},bases:{},removed:[],added:[]};}
export function normaliseChanges(value) {
  const result=emptyChanges();if(!plain(value))return result;
  // Capped at the backup format's limits, so an export always parses
  // back: uncapped, 5,001 added bottles exported a file restore then
  // rejected, and an oversized removed list was dropped whole.
  // Demo records are stripped before the caps, not after: 5,000 demo
  // bottles once crowded a real bottle out of its own backup.
  for(const field of ['edits','bases'])if(plain(value[field]))for(const [id,record] of Object.entries(value[field])){if(Object.keys(result[field]).length>=5000)break;if(validRecord(record)&&record.id===id&&!isDemoRecord(record)&& !['__proto__','constructor','prototype'].includes(id))result[field][id]=cleanRecord(record);}
  result.removed=Array.isArray(value.removed)?[...new Set(value.removed.filter(id=>typeof id==='string'&&id.length>0&&id.length<=120&&!isDemoId(id)))].slice(0,5000):[];
  if(Array.isArray(value.added)){const seen=new Set();result.added=value.added.filter(record=>validRecord(record)&&!isDemoRecord(record)&&!seen.has(record.id)&&seen.add(record.id)).slice(0,5000).map(cleanRecord);}
  return withoutDemoChanges(result);
}
// Integrity checksum over the backup contents (not the export time), so a
// truncated, corrupted or hand-edited file is rejected before anything is
// replaced. Older backups without a checksum still restore; the field-by-
// field validation below applies either way. This is corruption detection,
// not a signature — anyone can recompute it.
export function backupChecksum(backup) {
  const {checksum,exportedAt,...contents}=backup;
  const text=JSON.stringify(contents);
  let hash=0x811c9dc5;
  for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,0x01000193)>>>0;}
  return hash.toString(16).padStart(8,'0');
}
// Day preferences as they may leave the device in a backup file. A
// chosen town travels; device coordinates never do — the backup is a
// file the wearer may share or store anywhere, and "device" mode on
// the restoring device asks permission and finds its own position.
// Every field is whitelisted and capped, so an export always parses
// back instead of being rejected by its own restore checks.
const cleanDay=day=>{
  const source=plain(day)?day:{};
  const locationMode=source.locationMode==='device'?'device':'place';
  const text=(value,fallback,limit)=>typeof value==='string'&&value.length<=limit?value:fallback;
  const clean={
    weatherMode:source.weatherMode==='manual'?'manual':'live',
    locationMode,
    weather:text(source.weather,'Cool',40),
    occasion:text(source.occasion,'Work',40),
    note:text(source.note,'',80),
  };
  if(locationMode==='place'&&validLocation(source.location)){
    const {name,country,admin1,latitude,longitude,timezone}=source.location;
    clean.location={name,latitude,longitude,
      ...(typeof country==='string'&&country.length<100?{country}:{}),
      ...(typeof admin1==='string'&&admin1.length<100?{admin1}:{}),
      ...(typeof timezone==='string'&&timezone.length<60?{timezone}:{})};
  }
  return clean;
};
export function makeBackup(changes,saved,day,now=new Date(),journal=emptyJournal(),wishlist,verdicts) {
  const cleanSaved=ids(saved)?[...new Set(saved)]
    :[...new Set((Array.isArray(saved)?saved:[]).filter(id=>typeof id==='string'&&id.length>0&&id.length<=120))].slice(0,5000);
  const result={format:'sillage-explorer',version:2,journal:normaliseJournal(withoutDemoJournal(journal)),exportedAt:now.toISOString(),collection:normaliseChanges(changes),saved:cleanSaved,day:cleanDay(day)};
  if(wishlist!==undefined)result.wishlist=normaliseWishlist(wishlist);
  if(verdicts!==undefined)result.verdicts=normaliseVerdicts(verdicts);
  result.checksum=backupChecksum(result);
  return result;
}
export function parseBackup(text) {
  if(typeof text!=='string'||text.length>2_000_000)throw Error('Choose a Sillage explorer JSON backup smaller than 2 MB.');
  let value;try{value=JSON.parse(text);}catch{throw Error('This file is not valid JSON. Choose an exported Sillage backup.');}
  if(!plain(value)||value.format!=='sillage-explorer'||![1,2].includes(value.version))throw Error('This is not a supported Sillage explorer backup. Your data has not changed.');
  if(value.checksum!==undefined&&value.checksum!==backupChecksum(value))throw Error('This backup file looks damaged or edited since export (checksum mismatch). Your data has not changed.');
  const changes=value.collection;
  if(!plain(changes)||!plain(changes.edits)||!plain(changes.bases)||!ids(changes.removed)||!Array.isArray(changes.added)||changes.added.length>5000)throw Error('The backup collection is incomplete or invalid.');
  for(const field of ['edits','bases']){
    if(Object.keys(changes[field]).length>5000)throw Error('The backup contains too many edits.');
    for(const [id,record] of Object.entries(changes[field]))if(['__proto__','constructor','prototype'].includes(id)||!validRecord(record)||record.id!==id)throw Error('The backup contains an invalid collection record.');
  }
  if(changes.added.some(record=>!validRecord(record))||new Set(changes.added.map(r=>r.id)).size!==changes.added.length||!ids(value.saved)||!plain(value.day))throw Error('The backup contains invalid records or preferences.');
  if(value.day.location!==undefined&&!validLocation(value.day.location))throw Error('The backup city is invalid.');
  const dayField=(field,limit)=>value.day[field]===undefined
    ||(typeof value.day[field]==='string'&&value.day[field].length<=limit);
  if(!dayField('weather',40)||!dayField('occasion',40)||!dayField('note',80)
    ||(value.day.weatherMode!==undefined&&!['live','manual'].includes(value.day.weatherMode))
    ||(value.day.locationMode!==undefined&&!['device','place'].includes(value.day.locationMode)))
    throw Error('The backup day preferences are invalid.');
  if(value.version===2&&!validJournal(value.journal))throw Error('The backup journal is invalid.');
  if(value.wishlist!==undefined&&(!Array.isArray(value.wishlist)||value.wishlist.length>500||value.wishlist.some(record=>!validWishlistItem(record))||new Set(value.wishlist.map(r=>r.id)).size!==value.wishlist.length))throw Error('The backup wishlist is invalid.');
  if(value.verdicts!==undefined&&!validVerdicts(value.verdicts))throw Error('The backup verdicts are invalid.');
  const result=makeBackup(changes,value.saved,value.day,new Date(),value.journal,value.wishlist,value.verdicts);if(value.version===1){result.version=1;delete result.journal;result.checksum=backupChecksum(result);}return result;
}
export function backupSummary(backup,seed,catalogue) {
  const records=mergeCollection(seed,backup.collection);
  return {records:records.length,fragrances:records.filter(r=>r.productType==='fragrance').length,saved:backup.saved.filter(id=>findProfile(catalogue,id)).length,wishlist:backup.wishlist?backup.wishlist.length:0,verdicts:backup.verdicts?Object.keys(backup.verdicts).length:0};
}
export function restoreBackup(storage,backup) {
  const writes=[[storageKeys.collection,backup.collection],[storageKeys.saved,backup.saved],[storageKeys.day,backup.day]];
  if(backup.journal!==undefined)writes.push([storageKeys.journal,backup.journal]);
  if(backup.wishlist!==undefined)writes.push([storageKeys.wishlist,backup.wishlist]);
  if(backup.verdicts!==undefined)writes.push([storageKeys.verdicts,backup.verdicts]);
  const old=writes.map(([key])=>[key,storage.getItem(key)]);
  try{for(const [key,value] of writes)storage.setItem(key,JSON.stringify(value));}
  catch(error){for(const [key,value] of old){try{value===null?storage.removeItem(key):storage.setItem(key,value);}catch{}}throw Error('Browser storage could not save this backup. Existing data has been kept.');}
}

// The account-sync payload is built from real records only. Demo wardrobe
// bottles live under their own storage key and are stripped here as well, so
// they can never reach another device through sync.
export function makeSyncPayload(records,saved,journal,wishlist,verdicts) {
  // The wishlist is normalised, not cloned raw: an item whose stored
  // price history held junk (or thousands of entries) would otherwise
  // sync that junk to the account and every other device verbatim.
  const seenRecords=new Set();
  const cleanRecords=withoutDemoRecords(records).filter(record=>validRecord(record)
    &&!seenRecords.has(record.id)&&seenRecords.add(record.id)).slice(0,5000)
    .map(cleanRecord).sort((a,b)=>a.id.localeCompare(b.id));
  const cleanSaved=[...new Set((Array.isArray(saved)?saved:[])
    .filter(id=>typeof id==='string'&&id.length>0&&id.length<=120))].slice(0,5000).sort();
  const payload={version:1,records:cleanRecords,saved:cleanSaved,journal:normaliseJournal(withoutDemoJournal(journal)),wishlist:normaliseWishlist(wishlist)};
  if(verdicts!==undefined)payload.verdicts=normaliseVerdicts(verdicts);
  return payload;
}

// One validator for the account-sync payload, used before writing it and
// before applying a copy that came back — a malformed or oversized payload
// never reaches the account row or replaces device data.
const keysWithin=(value,fields)=>plain(value)
  &&Object.keys(value).every(key=>fields.includes(key));
export function validSyncPayload(payload) {
  return keysWithin(payload,['version','records','saved','journal','wishlist','verdicts'])
    &&payload.version===1
    &&keysWithin(payload.journal,['version','ratings','entries'])
    &&(payload.journal?.entries||[]).every(entry=>keysWithin(entry,
      ['id','recordId','catalogueId','name','brand','when','occasion','weather','note','compliments','sprays','longevityHours']))
    &&(payload.records||[]).every(record=>keysWithin(record,
      ['id','name','brand','concentration','productType','variantStatus','catalogueId','photoId','note','reviewNote','sourceLabel','confirmedFrom','barcode','wearGroups','variantCandidates','sourceRows']))
    &&(payload.wishlist||[]).every(item=>keysWithin(item,
      ['id','catalogueId','brand','name','concentration','retailer','retailerUrl','size','price','priceObserved','priceNote','gap','priority','targetPrice','note','priceHistory']))
    &&Object.values(payload.verdicts||{}).every(entry=>keysWithin(entry,['verdict','note','updatedAt']))
    &&Array.isArray(payload.records)&&payload.records.length<=5000
    &&payload.records.every(validRecord)
    &&new Set(payload.records.map(r=>r.id)).size===payload.records.length
    &&ids(payload.saved)&&validJournal(payload.journal)
    &&(payload.wishlist===undefined||(Array.isArray(payload.wishlist)&&payload.wishlist.length<=500
      &&payload.wishlist.every(item=>validWishlistItem(item)
        &&(item.priceHistory===undefined||item.priceHistory.length<=PRICE_HISTORY_CAP))
      &&new Set(payload.wishlist.map(r=>r.id)).size===payload.wishlist.length))
    &&(payload.verdicts===undefined||validVerdicts(payload.verdicts));
}
