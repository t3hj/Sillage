import {matchesSearch,notesOf,findProfile,searchAliasText} from './engine.mjs';
const types = new Set(['fragrance','body_spray','aftershave']);
const clean = value => String(value ?? '').trim();
const key = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export const wearGroupOptions = [['daily','Fresh & everyday'],['warm','Warm & sunny'],['cool','Cool & cosy'],['evening','Dates & evenings']];
export function groupsForRecord(record, catalogue=[]) {
  if(record.productType!=='fragrance') return [];
  if(Array.isArray(record.wearGroups)) return wearGroupOptions.filter(([id])=>record.wearGroups.includes(id)).map(([id])=>id);
  const profile=findProfile(catalogue,record.catalogueId);
  if(!profile) return [];
  const groups=[];
  if(profile.occasions?.some(o=>['Work','University'].includes(o))) groups.push('daily');
  if(profile.weather?.some(w=>['Warm','Hot'].includes(w))) groups.push('warm');
  if(profile.weather?.some(w=>['Cold','Cool'].includes(w))) groups.push('cool');
  if(profile.occasions?.some(o=>['Date','Date Night','Night Out','Evening'].includes(o))) groups.push('evening');
  return groups;
}
export function filterWearGroup(records, group='', catalogue=[]) {
  return group?records.filter(record=>groupsForRecord(record,catalogue).includes(group)):records;
}

export function createRecordId(runtimeCrypto=globalThis.crypto) {
  // Record identifiers are local bookkeeping, not security credentials.
  const suffix=runtimeCrypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,12)}`;
  return 'local-'+suffix;
}

export function validRecord(record) {
  return !!record && typeof record.id==='string' && record.id.length>0 && record.id.length<120
    && !['__proto__','constructor','prototype'].includes(record.id)
    && typeof record.name==='string' && record.name.trim().length>0 && record.name.length<=120
    && typeof record.brand==='string' && record.brand.trim().length>0 && record.brand.length<=120
    && types.has(record.productType)
    && ['confirmed','unconfirmed'].includes(record.variantStatus)
    && typeof record.concentration==='string' && record.concentration.length<=80
    && ['note','reviewNote','sourceLabel','confirmedFrom','barcode'].every(field=>record[field]===undefined||(typeof record[field]==='string'&&record[field].length<=3000))
    && ['catalogueId','photoId'].every(field=>record[field]===undefined||record[field]===null||(typeof record[field]==='string'&&record[field].length<=120))
    && ['wearGroups','variantCandidates'].every(field=>record[field]===undefined||(Array.isArray(record[field])&&record[field].length<=50&&record[field].every(x=>typeof x==='string'&&x.length<=120)))
    && (record.sourceRows===undefined||(Array.isArray(record.sourceRows)&&record.sourceRows.length<=1000&&record.sourceRows.every(Number.isInteger)));
}
// Fields a record may carry into a backup or the account copy;
// anything else an imported file attached stays behind, as with the
// day preferences. Demo records are stripped before either.
const recordFields=['id','name','brand','concentration','productType','variantStatus',
  'catalogueId','photoId','note','reviewNote','sourceLabel','confirmedFrom','barcode',
  'wearGroups','variantCandidates','sourceRows'];
export function cleanRecord(record) {
  const clean={};
  for(const field of recordFields)if(record[field]!==undefined)clean[field]=Array.isArray(record[field])?[...record[field]]:record[field];
  return clean;
}
export function mergeCollection(seed, changes={}) {
  if(!changes||typeof changes!=='object')changes={};
  const removed=new Set(Array.isArray(changes.removed)?changes.removed:[]);
  const edits=changes.edits && typeof changes.edits==='object'?changes.edits:{};
  const records=(Array.isArray(seed)?seed:[]).filter(validRecord).map(record=>{
    const edit=edits[record.id],base=changes.bases?.[record.id];
    if(!validRecord(edit)||edit.id!==record.id)return cleanRecord(record);
    // New edits retain their baseline so later seed corrections survive when a user
    // only changed a note or wearing group. Legacy complete overrides are preserved.
    if(!validRecord(base)||base.id!==record.id)return cleanRecord(edit);
    // A field the edit removed (a cleared note, an unlinked scent)
    // stays removed: union of keys, whitelisted fields only, so a
    // stray field on an imported edit never reaches the shelf.
    const merged=cleanRecord(record);
    for(const field of recordFields){
      if(JSON.stringify(edit[field])===JSON.stringify(base[field]))continue;
      if(edit[field]===undefined)delete merged[field];
      else merged[field]=edit[field];
    }
    return validRecord(merged)?merged:cleanRecord(record);
  });
  const ids=new Set(records.map(r=>r.id));
  for(const record of Array.isArray(changes.added)?changes.added:[]) {
    if(validRecord(record)&&!ids.has(record.id)) {records.push(cleanRecord(record));ids.add(record.id);}
  }
  return records.filter(record=>!removed.has(record.id));
}
export function needsReview(record) {
  return record?.variantStatus!=='confirmed'||!record.concentration?.trim?.();
}
export function eligibleOwnedProfiles(records, catalogue) {
  const ids=new Set();
  return (Array.isArray(records)?records:[]).flatMap(record=>{
    if(!record||typeof record!=='object')return [];
    if(record.productType!=='fragrance'||needsReview(record)||!record.catalogueId) return [];
    const profile=findProfile(catalogue,record.catalogueId);
    if(!profile || ids.has(profile.id) || key(profile.concentration)!==key(record.concentration)
      || (![...(profile.topNotes||[]),...(profile.middleNotes||[]),...(profile.baseNotes||[])].length && !profile.notesUnavailable)
      || !profile.weather?.length || !profile.occasions?.length) return [];
    ids.add(profile.id);return [profile];
  });
}
export function duplicateRecord(record, records, exceptId='', catalogue=[]) {
  if(!record||!Array.isArray(records))return undefined;
  // The same scent under its old id is the same bottle: bulk import
  // learned this in round 34, the manual add had not.
  const canon=id=>findProfile(catalogue,id)?.id||id;
  return records.find(r=>r&&r.id!==exceptId && (
    (record.catalogueId && canon(record.catalogueId)===canon(r.catalogueId))
    || (key(record.name)===key(r.name)&&key(record.brand)===key(r.brand)&&key(record.concentration)===key(r.concentration)&&record.productType===r.productType)
  ));
}
export function searchCollection(records,query='',filter='all',catalogue=[]) {
  return (Array.isArray(records)?records:[]).filter(r=>r&&typeof r==='object').filter(r=>{
    const profile=findProfile(catalogue,r.catalogueId);
    return matchesSearch([r.name,r.brand,searchAliasText(r.brand,r.name),r.concentration,r.note,profile?.family,...(profile?notesOf(profile):[])].join(' '),query);
  })
    .filter(r=>filter==='review'?needsReview(r):filter==='fragrance'?r.productType==='fragrance':filter==='grooming'?r.productType!=='fragrance':true);
}
