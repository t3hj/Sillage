import {OfflineSupport} from './offline.mjs';
import {emptyJournal,normaliseJournal,logWear,localDay,checkInFor,updateWearDetails,firstRating} from './journal.mjs';
import {rotationProfiles,shelfBalance,wardrobeRotation,journalHeadline} from './wardrobe.mjs';
import {noteCatalogue,scentsWithNote,relatedNotes,tasteProfile} from './discovery.mjs';
import {verdictOptions,verdictLabels,normaliseVerdicts,setVerdict,verdictFor,verdictCounts,verdictTotal} from './verdicts.mjs';
import {searchCatalogue,facetOptions,activeFilterCount,closestNoteMatches,sortOptions,strengthLevels,matchExplanation,noteTiers} from './search.mjs';
import {accordBars,accordSummary,accordForNote,accordMotifSvg,accordShareLabel} from './accords.mjs';
import {rankFragrances, notesOf, occasionsOf, applyWearingGuidance,matchesSearch,similarProfiles,layeringProfiles,findProfile,noteKey,timeOfDayFor,concentrationText,subfamilyText,editionLine,monogramFor,photoCreditModel,estimatedFields,isEstimated,expandGuidance,tileFor,searchAliasText} from './engine.mjs';
import {mergeCollection,eligibleOwnedProfiles,duplicateRecord,searchCollection,needsReview,createRecordId,wearGroupOptions,groupsForRecord,filterWearGroup,validRecord} from './collection.mjs';
import {gapOptions,gapLabels,priorityOptions,priorityLabels,validWishlistItem,normaliseWishlist,sortWishlist,wishlistTotal,wishlistForProfile,createWishlistId,wishlistItemFromProfile,wishlistMatchesProfile} from './wishlist.mjs';
import {scentOfTheDay,scentOfTheDayText,thisOrThatPool,thisOrThatPair,thisOrThatKey,normaliseThisOrThat,recordThisOrThatVote,thisOrThatStandings,listExport,listExportMarkdown,listExportCsv,scentHash,parseScentHash,buildVerdictCard,verdictCardText,drawVerdictCard,verdictCardSize,verdictCardFileName} from './community.mjs';
import {storageKeys,emptyChanges,normaliseChanges,makeBackup,parseBackup,backupSummary,restoreBackup,makeSyncPayload,validSyncPayload} from './storage.mjs';
import {demoWardrobeKey,demoWardrobeLabel,demoRecords,normaliseDemoState,activateDemoState,clearedDemoState,pruneDemoState,isDemoRecord,withoutDemoRecords,withoutDemoJournal} from './demo-wardrobe.mjs';
import {defaultLocation,validLocation,conditionLabel,contextFromWeather,weatherIsFresh,fetchWeather,searchLocations} from './weather.mjs';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (name) => {
  const paths = {search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',bookmark:'<path d="M6 3h12v18l-6-4-6 4Z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',sliders:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="currentColor"/><circle cx="15" cy="17" r="2.5" fill="currentColor"/>',leaf:'<path d="M20 3C5 1 0 13 9 19c7 4 13-5 11-16Z"/><path d="M4 22 16 9"/>'};
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]||''}</svg>`;
};
let popularNotes = [];
const weathers = ['Cold','Cool','Mild','Warm','Hot','Rainy','Humid','Dry'];
const occasions = ['Work','University','Casual','Date Night','Night Out','Formal','Gym','Outdoor','Home','Evening'];
const weatherLabels = {Cold:'Cold · below 10°C',Cool:'Cool · 10–15°C',Mild:'Mild · 15–20°C',Warm:'Warm · 20–25°C',Hot:'Hot · 25°C+',Rainy:'Rainy',Humid:'Humid',Dry:'Dry'};
const categoryLabels = [['all','All scents'],['fresh','Fresh & aromatic'],['woody','Woody'],['amber','Amber & gourmand'],['floral','Floral & fruity'],['saved','Saved']];
let catalogue=[];
let photos={},photosLoaded=false;
let collectionSeed=[];
let journal=emptyJournal();try{journal=normaliseJournal(JSON.parse(localStorage.getItem(storageKeys.journal)||'null'));}catch{}
let collectionChanges=emptyChanges();
try {collectionChanges=normaliseChanges(JSON.parse(localStorage.getItem(storageKeys.collection)||'null'));} catch {}
const ownedRecords=()=>mergeCollection(collectionSeed,collectionChanges);
const ownedProfiles=()=>eligibleOwnedProfiles(ownedRecords(),catalogue);
const isOwned=id=>ownedProfiles().some(f=>f.id===id);
let demoState=null;try{demoState=normaliseDemoState(JSON.parse(localStorage.getItem(demoWardrobeKey)||'null'));}catch{}
const demoWardrobeRecords=()=>demoState?.status==='active'?demoRecords(catalogue,demoState.catalogueIds).filter(record=>!ownedRecords().some(real=>real.catalogueId===record.catalogueId)):[];
const displayRecords=()=>[...ownedRecords(),...demoWardrobeRecords()];
const pickProfiles=()=>eligibleOwnedProfiles(displayRecords(),catalogue);
const isDemoProfile=id=>demoWardrobeRecords().some(record=>record.catalogueId===id);
function persistDemoState(){try{localStorage.setItem(demoWardrobeKey,JSON.stringify(demoState));return true;}catch{return false;}}
function pruneDemoForReal(){if(demoState?.status!=='active')return;const next=pruneDemoState(demoState,new Set(ownedRecords().map(record=>record.catalogueId).filter(Boolean)));if(JSON.stringify(next)!==JSON.stringify(demoState)){demoState=next;persistDemoState();}}
const isSaved=f=>state.saved.some(sid=>sid===f.id||(Array.isArray(f.aliases)&&f.aliases.includes(sid)));
let collectionQuery='', collectionFilter='all', collectionLimit=12, collectionSort='imported', collectionGroup='', collectionOccasion='';
let recommendationScope='owned';
let compareQuery='',compareDiffOnly=false;
let compareTools=null;
const loadCompare=()=>compareTools?Promise.resolve(compareTools):import('./compare.mjs').then(m=>(compareTools=m));
let blindBuyTools=null;
const loadBlindBuy=()=>blindBuyTools?Promise.resolve(blindBuyTools):import('./blind-buy.mjs').then(m=>(blindBuyTools=m));
let priceTools=null;
const loadPrice=()=>priceTools?Promise.resolve(priceTools):import('./price.mjs').then(m=>(priceTools=m));
let voteTools=null;
const loadVotes=()=>voteTools?Promise.resolve(voteTools):import('./votes.mjs').then(m=>(voteTools=m));
function votesProfile(f){
  loadVotes().then(tools=>{
    const slot=$('#votes-slot');
    if(slot&&detailOpenId===f.id&&$('#detail').open)tools.mountVotes(slot,f,esc);
  }).catch(()=>{});
}
let ugcTools=null;
const loadUgc=()=>ugcTools?Promise.resolve(ugcTools):import('./ugc-upload.mjs').then(m=>(ugcTools=m));
function ugcProfile(f){
  loadUgc().then(tools=>{
    const slot=$('#ugc-photo-slot');
    if(slot&&detailOpenId===f.id&&$('#detail').open)
      tools.mountUgcPhoto(slot,f,esc,{catalogueIds:catalogue.map(entry=>entry.id),hasPhoto:Boolean(photos[f.id]?.path)});
  }).catch(()=>{});
}
let calTools=null,calView=null;
const loadCal=()=>calTools?Promise.resolve(calTools):import('./scent-calendar.mjs').then(m=>(calTools=m));
const blindBuyContext=(wishlistItem=null)=>({catalogue,collection:ownedRecords(),journal,verdicts,wishlistItem});
function blindBuyProfile(f){
  loadBlindBuy().then(tools=>{
    const slot=$('#blind-buy-slot');
    if(slot&&detailOpenId===f.id&&$('#detail').open)
      slot.innerHTML=tools.blindBuySectionHtml(tools.blindBuyCheck(f,blindBuyContext(wishlistForProfile(wishlist,f.id,f.aliases))),esc);
  }).catch(()=>{});
}
function blindBuyWishlist(items){
  loadBlindBuy().then(tools=>{
    if(state.view!=='wishlist')return;
    const rows=tools.blindBuyWishlistRows(items,blindBuyContext(),esc);
    for(const row of rows){
      const slot=document.querySelector(`[data-blind-buy="${CSS.escape(row.itemId)}"]`);
      if(slot)slot.innerHTML=row.html;
    }
    const strip=$('#blind-buy-strip');
    if(strip)strip.innerHTML=tools.blindBuyStripHtml(rows.map(r=>r.check));
  }).catch(()=>{});
}
const compareHashOf=ids=>`#compare${ids.length?`=${ids.join(',')}`:''}`;
const isCompareHash=()=>/^#compare(=|$)/.test(location.hash);
const isScentHash=()=>/^#scent(=|$)/.test(location.hash);
let undoCollectionChanges=null;
function persistCollection() {
  try {localStorage.setItem(storageKeys.collection,JSON.stringify(collectionChanges));pruneDemoForReal();queueAccountSync();return true;}catch{return false;}
}
let wishlistSeed=[];
let wishlistObservedAt='';
let wishlist=[];
let undoWishlistState=null;
function persistWishlist() {try {localStorage.setItem(storageKeys.wishlist,JSON.stringify(wishlist));queueAccountSync();return true;}catch{return false;}}
let verdicts={};try{verdicts=normaliseVerdicts(JSON.parse(localStorage.getItem(storageKeys.verdicts)||'null'));}catch{}
function persistVerdicts() {try {localStorage.setItem(storageKeys.verdicts,JSON.stringify(verdicts));queueAccountSync();return true;}catch{return false;}}
const verdictTag=f=>{const entry=verdictFor(verdicts,f.id,f.aliases);return entry?`<span class="verdict-tag verdict-${entry.verdict}">${esc(verdictLabels[entry.verdict])}</span>`:'';};
const readSaved = () => {try {const value=JSON.parse(localStorage.getItem(storageKeys.saved)||'[]'); return Array.isArray(value)?value.filter(x=>typeof x==='string'):[];}catch{return [];}};
const state = {view:'collection', query:'', notes:[], noteMode:'any', noteTier:'', accord:'', excludeAccord:'', excludeNotes:'', weather:'', occasion:'', brand:'', family:'', concentration:'', season:'', timeOfDay:'', vibe:'', minLongevity:'', minSillage:'', shelf:'all', verdict:'', yearFrom:'', yearTo:'', category:'all', sort:'curated', limit:12, compare:[], saved:readSaved(), context:{weather:'Cool',occasion:'Work',note:''}};
let dayPrefs={};try {dayPrefs=JSON.parse(localStorage.getItem(storageKeys.day)||'{}')||{};}catch{}
let weatherMode=dayPrefs.weatherMode==='manual'?'manual':'live';
let weatherLocation=validLocation(dayPrefs.location)?dayPrefs.location:{...defaultLocation};
let weatherSnapshot=dayPrefs.snapshot&&Number.isFinite(dayPrefs.snapshot.current?.temperature_2m)?dayPrefs.snapshot:null;
let locationMode=dayPrefs.locationMode==='device'?'device':'place';
let locationBusy=false,locationFailure='',locationRequest=0;
let weatherBusy=false,weatherError='',weatherRequest=0;
let cityOpen=false,cityQuery='',cityResults=[],cityBusy=false,cityError='',cityRequest=0;
let manualWeather=weathers.includes(dayPrefs.weather)?dayPrefs.weather:'Cool';
state.context={weather:manualWeather,occasion:occasions.includes(dayPrefs.occasion)?dayPrefs.occasion:'Work',note:typeof dayPrefs.note==='string'&&dayPrefs.note.length<=80?dayPrefs.note:''};
const locationKey=place=>`${place.latitude},${place.longitude}`;
const activeWeather=()=>navigator.onLine!==false&&weatherMode==='live'&&weatherIsFresh(weatherSnapshot)&&weatherSnapshot.locationKey===locationKey(weatherLocation);
function recommendationContext() {
  return {...state.context,...(activeWeather()?contextFromWeather(weatherSnapshot):{weather:manualWeather,weatherTags:[],temperature:null,dayKey:new Date().toLocaleDateString('en-CA')}),timeOfDay:timeOfDayFor()};
}
function persistDay() {try {localStorage.setItem(storageKeys.day,JSON.stringify({weatherMode,locationMode,location:weatherLocation,snapshot:weatherSnapshot,weather:manualWeather,occasion:state.context.occasion,note:state.context.note}));}catch{}}
async function refreshWeather(force=false) {
  if(weatherBusy&&!force)return;
  const request=++weatherRequest,place={...weatherLocation};weatherBusy=true;weatherError='';
  if(state.view==='recommend')renderRecommendations();
  try {const snapshot=await fetchWeather(place);if(request!==weatherRequest)return;weatherSnapshot={...snapshot,locationKey:locationKey(place)};if(weatherMode==='live')state.context.weather=contextFromWeather(snapshot).weather;persistDay();}
  catch {if(request===weatherRequest)weatherError='Current weather could not be refreshed. Retry, or use a manual setting.';}
  finally {if(request===weatherRequest){weatherBusy=false;if(state.view==='recommend')renderRecommendations();}}
}
let locationTools=null;
const loadLocation=()=>locationTools?Promise.resolve(locationTools):import('./location.mjs').then(m=>(locationTools=m));
async function useDeviceLocation() {
  if(locationBusy)return;
  const request=++locationRequest;locationBusy=true;locationFailure='';
  if(state.view==='recommend')renderRecommendations();
  try {
    const {devicePosition,nameDevicePosition}=await loadLocation();
    const position=await devicePosition();if(request!==locationRequest)return;
    locationMode='device';weatherLocation=position;weatherSnapshot=null;weatherMode='live';cityOpen=false;persistDay();
    refreshWeather(true);
    try {const named=await nameDevicePosition(position);if(request===locationRequest&&locationMode==='device'){weatherLocation=named;persistDay();}}catch{if(request===locationRequest)locationFailure='Weather uses your current coordinates. The nearby area name could not be loaded.';}
  }catch(error){if(request===locationRequest)locationFailure=error.message;}
  finally{if(request===locationRequest){locationBusy=false;if(state.view==='recommend')renderRecommendations();}}
}
async function refreshRememberedLocation() {
  if(locationMode==='device'){try{const {locationPermissionGranted}=await loadLocation();if(await locationPermissionGranted())return useDeviceLocation();}catch{}}
  if(weatherMode==='live')return refreshWeather();
}
function renderDayWeather() {
  const live=activeWeather(),current=live?weatherSnapshot.current:null;
  const place=[weatherLocation.admin1,weatherLocation.country].filter(Boolean).join(', ')||weatherLocation.name;
  const time=current?String(current.time).slice(11,16):'';
  const low=weatherSnapshot?.daily?.temperature_2m_min?.[0],high=weatherSnapshot?.daily?.temperature_2m_max?.[0];
  const summary=live?`${Math.round(current.temperature_2m)}°C · ${conditionLabel(current.weather_code)} · Feels like ${Math.round(current.apparent_temperature??current.temperature_2m)}°C`:weatherBusy&&weatherMode==='live'?'Checking current weather…':'Your weather, your choice.';
  const detail=live?`Conditions at ${time} · ${weatherSnapshot.timezone}${Number.isFinite(low)&&Number.isFinite(high)?` · Today ${Math.round(low)}–${Math.round(high)}°C`:''}`:weatherMode==='manual'?`Manual ${manualWeather.toLowerCase()} scenario. Switch to current weather whenever you like.`:`Using the manual ${manualWeather.toLowerCase()} setting until current weather is available.`;
  return `<section class="day-weather" aria-label="Weather for recommendations"><div class="day-weather-top"><div><p class="eyebrow">${live?'CURRENT WEATHER':'SET THE SCENE'}</p><h2>${esc(weatherLocation.name)}</h2><p class="weather-now" role="status">${esc(summary)}</p><p class="weather-place">${esc(place)} · <button class="text-button" data-change-city>Change town</button></p><div class="location-actions"><button class="button outline small" data-use-location ${locationBusy?'disabled':''}>${locationBusy?'Finding your location…':'Use my location ↗'}</button>${locationMode==='device'?'<span class="hint">Device location · refreshed while you use Sillage</span>':''}</div></div><div class="weather-actions"><div class="weather-mode" role="group" aria-label="Weather source"><button data-weather-mode="live" aria-pressed="${weatherMode==='live'}" class="${weatherMode==='live'?'active':''}">Current weather</button><button data-weather-mode="manual" aria-pressed="${weatherMode==='manual'}" class="${weatherMode==='manual'?'active':''}">Set manually</button></div><button class="text-button" data-refresh-weather ${weatherBusy?'disabled':''}>${weatherBusy?'Updating…':'Refresh ↻'}</button></div></div>${locationFailure?`<p class="weather-error" role="status">${esc(locationFailure)}</p>`:''}${weatherError&&weatherMode==='live'?`<p class="weather-error" role="status">${esc(weatherError)}${live?' The last available conditions are still shown.':''}</p>`:''}${cityOpen?`<form id="city-form" class="city-form"><label for="city-query">Find a city or town</label><div><input id="city-query" type="search" placeholder="City or town" autocomplete="off" minlength="2" maxlength="100" required value="${esc(cityQuery)}"><button class="button small" ${cityBusy?'disabled':''}>${cityBusy?'Searching…':'Search cities'}</button></div><p class="hint">Choose a city below. Your selection stays on this browser.</p>${cityError?`<p role="status" class="weather-error">${esc(cityError)}</p>`:''}<div class="city-results">${cityResults.map((city,i)=>`<button type="button" data-city-index="${i}">${esc([city.name,city.admin1,city.country].filter(Boolean).join(', '))} <span aria-hidden="true">↗</span></button>`).join('')}</div></form>`:''}<details class="weather-details"><summary>Weather details &amp; source</summary><p class="weather-meta">${esc(detail)}</p><p class="weather-credit">Weather data: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo ↗</a>. Local forecast conditions; refreshes while this page is open. Use my location asks permission and shares coordinates with Open-Meteo for weather and <a href="https://www.bigdatacloud.com/" target="_blank" rel="noopener noreferrer">BigDataCloud</a> for the area name. Coordinates are rounded to about 100 m; device and forecast accuracy vary. There is no background tracking. Manual settings always remain available.</p></details></section>`;
}
function bindDayWeather() {
  $('#city-query')?.addEventListener('input',e=>{cityQuery=e.target.value;});
  $('#city-form')?.addEventListener('submit',async event=>{
    event.preventDefault();const request=++cityRequest;cityQuery=$('#city-query').value.trim();cityBusy=true;cityError='';cityResults=[];renderRecommendations();
    try {const results=await searchLocations(cityQuery);if(request!==cityRequest)return;cityResults=results;if(!results.length)cityError='No cities found. Try a nearby town or a different spelling.';}
    catch {if(request===cityRequest)cityError='City search is unavailable. Try again, or keep using a manual weather setting.';}
    finally {if(request===cityRequest){cityBusy=false;if(state.view==='recommend')renderRecommendations();}}
  });
}
const curated=['bleu-de-chanel-edp','maison-margiela-jazz-club','jomalone-wood-sage-sea-salt','dior-homme-intense','tf-oud-wood','kilian-angels-share','chanel-allure-homme-sport','parfums-de-marly-layton','hermes-terre-dhermes'];
const themes={Woody:['#e4e8df','#525c42'],Chypre:['#e8e6dc','#6a6544'],Aquatic:['#e0e9e8','#426e71'],Citrus:['#eeecd9','#77652a'],Fresh:['#e5e9df','#55684f'],Amber:['#eee3d7','#8a5527'],Oriental:['#e9e1d8','#865332'],Gourmand:['#e8dfd6','#7f5128'],Floral:['#eee3e0','#7d5a4f'],Fougère:['#e4e5e9','#66647a'],Leather:['#e6e0d8','#6f5442'],Aromatic:['#e1e7e7','#466571'],Fruity:['#f0e3da','#8a5a44'],Musk:['#e7e4ec','#5d5570']};
const theme=f=>themes[f.family]||themes.Woody;
// prompt: monogram tile asks owners for a photo.
function bottle(f,eager=false,prompt=false) {
  const photo=photos[f.id];
  const conc=concentrationText(f);
  const tile=tileFor(f);
  const caption=tile.note||(tile.family==='Oriental'?'Amber':tile.family);
  const mono=`<span class="bottle-mono" aria-hidden="true" style="--mono-bg:${tile.background};--mono-ink:${tile.ink};--mono-accent:${tile.accent}"><span aria-hidden="true">${esc(monogramFor(f))}</span><small class="bottle-mono-note">${esc(caption)}</small>${prompt&&!photo?.path?'<small class="bottle-mono-prompt">Own this bottle? Offer your photo</small>':'<small>Bottle photo unavailable</small>'}</span>`;
  if(!photo?.path) return `<span class="bottle-visual no-photo">${mono}</span>`;
  const dims=Number.isInteger(photo.width)&&photo.width>0&&Number.isInteger(photo.height)&&photo.height>0
    ?` width="${photo.width}" height="${photo.height}"`:'';
  return `<span class="bottle-visual"><img class="bottle-photo" src="${esc(photo.path)}"${dims} alt="${esc(f.brand)} ${esc(f.name)}${conc?` — ${esc(conc)}`:''} bottle" loading="${eager?'eager':'lazy'}"${eager?' fetchpriority="high"':''} decoding="async">${mono}</span>`;
}
// Estimated fields named exactly (longevity: 97% of profiles).
function estimatedNote(f) {
  const labels={description:'the description',occasions:'occasion tags',weather:'weather tags',seasons:'season tags',timeOfDay:'time-of-day tags',vibes:'vibe tags',longevity:'the longevity rating',sillage:'the trail rating',intensity:'the intensity rating'};
  const named=[...new Set(estimatedFields(f).map(field=>labels[field]).filter(Boolean))];
  return named.length?`; estimated for this profile: ${named.join(', ')}`:'';
}
function photoCredit(f) {
  if(!photosLoaded) return 'Bottle photos could not be loaded just now, so this profile shows its designed monogram tile. Refresh to try again.';
  const model=photoCreditModel(photos[f.id]);
  if(!model.hasPhoto) return esc(model.note);
  const link=(href,label)=>`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
  const parts=[model.credit?`Product photo: ${esc(model.credit)}`:'Product photo (credit not recorded)'];
  if(model.licence) parts.push(`Licence: ${model.licenceUrl?link(model.licenceUrl,model.licence):esc(model.licence)}`);
  else parts.push('Licence not recorded for this legacy photo');
  if(model.source) parts.push(link(model.source,'Source'));
  return `${parts.join(' · ')}. Bottle size and packaging may vary.`;
}

// Data-honesty markers and the note journey visual (notes.css).
// Each note carries the drawn motif for its computed accord family
// (accordMotifSvg in accords.mjs, shared with the guide pages).
const estTag=(f,field)=>isEstimated(f,field)?'<span class="est-tag" title="Estimated for this profile, not supplied by the source">estimated</span>':'';
const noteChip=n=>{const generic=/ notes$/i.test(n);const accord=accordForNote(n)||'none';return `<button class="note-chip${generic?' generic':''}" data-accord="${accord}" data-note-open="${esc(n)}" aria-label="Explore scents with ${esc(n)}${generic?' (a generic grouping from the source, not a specific note)':''}"${generic?' title="Generic grouping from the source, not a specific note"':''}>${accordMotifSvg(accord)}${esc(n)}</button>`;};
const chipMotif=n=>{const accord=accordForNote(n)||'none';return `data-accord="${accord}">${accordMotifSvg(accord)}`;};
// A stage band is washed with the motif of the accord family most of
// its notes fall into; ties keep listed order, ungrouped never wins.
const bandAccord=notes=>{const counts=new Map();for(const n of notes){const a=accordForNote(n);if(a)counts.set(a,(counts.get(a)||0)+1);}return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]||'none';};
const bandArt=notes=>accordMotifSvg(bandAccord(notes),'note-band-art');
function noteJourney(f){
  if(f.notesUnavailable) return '<p class="data-note">Official notes are not verified; no note pyramid is inferred.</p>';
  const stages=[['top','Opening','the first minutes',f.topNotes],['heart','The heart','as it settles',f.middleNotes],['base','The dry-down','hours later',f.baseNotes]];
  if(f.notesAreFlat){
    return `<div class="note-journey"><div class="note-journey-head"><span class="honesty-badge warn">Position not given by the source</span><span class="honesty-badge">${notesOf(f).length} key notes</span></div><div class="note-band" data-stage="flat" data-accord="${bandAccord(notesOf(f))}">${bandArt(notesOf(f))}<p class="note-band-label"><b>Key notes</b><span>listed together — no opening, heart or dry-down order is claimed</span></p><div class="note-chips-row">${notesOf(f).map(noteChip).join('')}</div></div><p class="note-journey-foot">The drawn motif and colour group each note by its computed accord family, not by what the ingredient looks like. Notes describe a fragrance profile, not an ingredient or allergen list.</p></div>`;
  }
  const listed=stages.filter(([, , ,notes])=>notes.length).length;
  const bands=stages.map(([stage,label,when,notes])=>notes.length
    ?`<div class="note-band" data-stage="${stage}" data-accord="${bandAccord(notes)}">${bandArt(notes)}<p class="note-band-label"><b>${label}</b><span>${when}</span></p><div class="note-chips-row">${notes.map(noteChip).join('')}</div></div>`
    :`<div class="note-band empty" data-stage="${stage}"><p class="note-band-label"><b>${label}</b><span>not supplied</span></p><p class="note-band-empty">The source lists no ${stage==='top'?'opening':stage==='heart'?'heart':'dry-down'} notes for this profile — nothing is inferred to fill the gap.</p></div>`).join('');
  return `<div class="note-journey"><div class="note-journey-head"><span class="honesty-badge${listed<3?' warn':''}">${listed} of 3 stages listed</span>${listed<3?'<span class="honesty-badge warn">Incomplete pyramid</span>':''}</div>${bands}<p class="note-journey-foot">The drawn motif and colour group each note by its computed accord family, not by what the ingredient looks like. A note can appear in more than one stage. Notes describe a fragrance profile, not an ingredient or allergen list.</p></div>`;
}
const journeyDots=f=>{
  const tiers=[f.topNotes,f.middleNotes,f.baseNotes];
  const label=f.notesAreFlat?'Key notes listed, position not given':`${tiers.filter(t=>t.length).length} of 3 note stages listed`;
  return `<span class="journey-dots" role="img" aria-label="${label}" title="${label}">${tiers.map(t=>`<i class="${f.notesAreFlat?'flat':t.length?'on':''}"></i>`).join('')}</span>`;
};
const tags = list => `<div class="tags">${list.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`;
const selectOptions=(values,current,placeholder,labels={}) => (placeholder?`<option value="">${esc(placeholder)}</option>`:'')+values.map(o=>`<option value="${esc(o)}" ${current===o?'selected':''}>${esc(labels[o]||o)}</option>`).join('');
function intro(title,description,eyebrow='THE SCENT LIBRARY') {return `<div class="intro"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${description}</p></div><div class="catalogue-stamp"><span class="dot"></span><b>${state.view==='collection'?ownedRecords().length+' collection entries':state.view==='wishlist'?wishlist.length+' on your wishlist':catalogue.length.toLocaleString('en-GB')+' scents, ready to explore'}</b><br>${state.view==='collection'?(demoWardrobeRecords().length?demoWardrobeLabel:'Added by you on this browser'):state.view==='wishlist'?'Watched, not bought yet':'Your fragrance library'}</div></div>`;}
function render() {
  document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===state.view);b.dataset.view===state.view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');});
  $('#nav-count').textContent=state.compare.length;$('#nav-count').hidden=!state.compare.length;
  if(state.view==='collection') renderCollection();
  else if(state.view==='wishlist') renderWishlist();
  else if(state.view==='recommend') renderRecommendations();
  else if(state.view==='compare'){if(compareTools)renderCompare();else{$('#main').innerHTML='<div class="loading">Bringing your scents together…</div>';loadCompare().then(()=>{if(state.view==='compare')render();});}}
  else if(state.view==='journal') renderJournal();
  else renderExplorer();
  renderTray();
}
const views=['collection','wishlist','explore','compare','recommend','journal'];
function go(view) {if(!views.includes(view))return;state.view=view;const hash=view==='compare'?compareHashOf(state.compare):`#${view}`;if(location.hash!==hash)history.pushState(null,'',hash);render();window.scrollTo({top:0,behavior:'instant'});$('#main').focus({preventScroll:true});}
// The checklist only ever shows on the collection view, so it loads
// with that view instead of riding the first paint.
let firstRunTools=null;
const loadFirstRun=()=>firstRunTools?Promise.resolve(firstRunTools):import('./first-run.mjs').then(m=>(firstRunTools=m));
function renderFirstRun() {
  if(!firstRunTools){loadFirstRun().then(()=>{if(state.view==='collection')render();}).catch(()=>{});return '';}
  let dismissed=false;try{dismissed=firstRunTools.firstRunDismissed(localStorage.getItem(firstRunTools.firstRunKey));}catch{}
  const checklist=firstRunTools.firstRunState({collection:ownedRecords().length,journal:journal.entries.length,wishlist:wishlist.length,saved:state.saved.length},dismissed);
  if(!checklist.visible)return '';
  return `<section class="first-run" aria-labelledby="first-run-title"><div class="first-run-head"><div><p class="eyebrow">GETTING STARTED</p><h2 id="first-run-title">Three steps to your first pick.</h2><p>${checklist.doneCount} of ${checklist.total} done. Everything stays on this device unless you sign in to sync.</p></div><button class="text-button" data-dismiss-first-run>Dismiss</button></div><ol class="first-run-steps">${checklist.steps.map(step=>`<li class="${step.done?'done':''}"><span class="first-run-mark" aria-hidden="true">${step.done?'✓':'○'}</span><span class="first-run-copy"><b>${esc(step.label)}${step.done?' <span class="sr-only">(done)</span>':''}</b><small>${esc(step.detail)}</small></span>${step.done?'':`<button class="button outline small" data-go="${step.view}">Start <span aria-hidden="true">↗</span></button>`}</li>`).join('')}</ol></section>`;
}
function renderCollection() {
  const records=ownedRecords();
  const fragranceCount=records.filter(r=>r.productType==='fragrance').length;
  const reviewCount=records.filter(needsReview).length;
  $('#main').innerHTML=`<div class="view-enter">${intro('A collection, unmistakably yours.','The bottles you own. The details that make them yours.','MY COLLECTION')}${renderFirstRun()}<div class="collection-toolbar">${displayRecords().length?`<div class="collection-summary"><span><b>${fragranceCount}</b> fragrance entries</span><span><b>${records.length-fragranceCount}</b> body &amp; grooming</span><span><b>${pickProfiles().length}</b> ready for daily picks</span>${demoWardrobeRecords().length?`<span><b>${demoWardrobeRecords().length}</b> demo bottles</span>`:''}</div>`:''}<button class="button outline small" data-bulk-import>Paste a list</button><button class="button small" data-new-owned>Add a fragrance <span aria-hidden="true">+</span></button></div>${demoBanner()}${reviewCount?`<section class="collection-review"><div><p class="eyebrow">A LITTLE CLARITY</p><h2>${reviewCount} variants need a closer look.</h2><p>Some names cover several concentrations or editions. Confirm the label on your bottle and link its matching profile for daily picks.</p></div><button class="button outline small" data-collection-filter="review">Review variants <span aria-hidden="true">↗</span></button></section>`:''}${displayRecords().length?`<div class="collection-controls"><div class="search-wrap">${icon('search')}<input type="search" id="collection-search" aria-label="Search my collection" placeholder="Search a bottle, brand or note…" value="${esc(collectionQuery)}"></div><label class="collection-sort"><span>Sort</span><select id="collection-sort" aria-label="Sort my collection"><option value="imported" ${collectionSort==='imported'?'selected':''}>Your list order</option><option value="name" ${collectionSort==='name'?'selected':''}>Name A–Z</option><option value="brand" ${collectionSort==='brand'?'selected':''}>Brand A–Z</option></select></label></div><div class="category-row" role="group" aria-label="Collection filter">${[['all','All entries'],['fragrance','Fragrances'],['review',`To confirm · ${reviewCount}`],['grooming','Body & grooming']].map(([id,label])=>`<button class="category ${collectionFilter===id?'active':''}" data-collection-filter="${id}" aria-pressed="${collectionFilter===id}">${label}</button>`).join('')}</div><div class="wear-group-controls"><label for="collection-group">Wear it your way</label><select id="collection-group" aria-label="Wearing group">${selectOptions(wearGroupOptions.map(([id])=>id),collectionGroup,'All settings',Object.fromEntries(wearGroupOptions))}</select><label for="collection-occasion">Occasion</label><select id="collection-occasion" aria-label="Collection occasion">${selectOptions(occasions,collectionOccasion,'Any occasion')}</select><p>Suggested settings, with room to overlap. Choose what feels right for you.</p></div>`:``}<div id="collection-results"></div><p class="data-note">Your collection starts empty. Add bottles from Explore or enter them manually. Changes save on this device first and sync to your account when you sign in. Review status in Data &amp; backup. Bookmarks remain a separate discovery shortlist.</p></div>`;
  $('#collection-search')?.addEventListener('input',e=>{collectionQuery=e.target.value;collectionLimit=12;renderCollectionResults();});
  $('#collection-sort')?.addEventListener('change',e=>{collectionSort=e.target.value;renderCollectionResults();});
  $('#collection-group')?.addEventListener('change',e=>{collectionGroup=e.target.value;collectionLimit=12;renderCollectionResults();});
  $('#collection-occasion')?.addEventListener('change',e=>{collectionOccasion=e.target.value;collectionLimit=12;renderCollectionResults();});
  renderCollectionResults();
}
function renderCollectionResults() {
  if(!displayRecords().length){$('#collection-results').innerHTML='<div class="empty"><h2>Your first bottle belongs here.</h2><p>Browse the catalogue to add a matching profile, use Add a fragrance for an unlisted bottle, or look around with a generated demo wardrobe first.</p><button class="button outline small" data-go="explore">Explore the catalogue ↗</button> <button class="button outline small" data-demo-try>Try a demo wardrobe</button></div>';return;}
  let records=filterWearGroup(searchCollection(displayRecords(),collectionQuery,collectionFilter,catalogue),collectionGroup,catalogue);
  if(collectionOccasion)records=records.filter(record=>{const profile=findProfile(catalogue,record.catalogueId);return profile&&occasionsOf(profile).includes(collectionOccasion);});
  if(collectionSort==='name')records.sort((a,b)=>a.name.localeCompare(b.name));
  if(collectionSort==='brand')records.sort((a,b)=>a.brand.localeCompare(b.brand)||a.name.localeCompare(b.name));
  $('#collection-results').innerHTML=`<div class="results-heading" role="status" aria-live="polite"><span><b>${records.length}</b> collection ${records.length===1?'entry':'entries'}</span><span>${demoWardrobeRecords().length?demoWardrobeLabel:collectionFilter==='review'?'Exact bottles make better picks.':'Your own scent wardrobe.'}</span></div><div class="grid collection-grid">${records.length?records.slice(0,collectionLimit).map(collectionCard).join(''):`<div class="empty"><h2>${collectionFilter==='review'?'No variants to review here.':'No bottles in this view.'}</h2><p>${collectionFilter==='review'?'Try another setting or view all of your entries.':'Try another name or browse all of your entries.'}</p><button class="button outline small" data-reset-collection>View all entries ↗</button></div>`}</div>${records.length>collectionLimit?`<div class="load-more"><button class="button outline" id="more-collection">More from your collection <span>${Math.min(12,records.length-collectionLimit)} more ↓</span></button></div>`:''}`;
  $('#more-collection')?.addEventListener('click',()=>{collectionLimit+=12;renderCollectionResults();});
}
function priceAlertsPanel(items,tools) {
  const alerts=tools.wishlistPriceAlerts(items);
  if(alerts.dormant) return `<section class="price-alerts" aria-label="Price alerts"><p class="eyebrow">PRICE ALERTS</p><p>Ready, but dormant: no retailer feed is connected yet, so there are no live prices to watch. Set a target price on any scent and, once a feed lands, drops to your target will show here. Nothing is sent anywhere.</p></section>`;
  const lines=alerts.triggered.map(({item,alert})=>`<li><b>${esc(item.brand)} ${esc(item.name)}</b> — £${alert.latest.price.toFixed(2)}${alert.latest.sizeMl?` (${alert.latest.sizeMl}ml)`:''} at ${esc(alert.latest.retailer)}, seen ${esc(alert.latest.observedAt)}${alert.kind==='target'?`, at or under your £${alert.target.toFixed(2)} target`:` , down ${alert.dropPct}% from £${alert.previous.price.toFixed(2)}`}</li>`).join('');
  return `<section class="price-alerts" aria-label="Price alerts"><p class="eyebrow">PRICE ALERTS</p>${alerts.triggered.length?`<ul>${lines}</ul>`:`<p>Watching ${alerts.watching} ${alerts.watching===1?'scent':'scents'} against your targets. No drops yet.</p>`}</section>`;
}
// Price tools load with the wishlist view, not first paint.
function fillPriceSlots(items) {
  const snapshot=wishlist;
  loadPrice().then(tools=>{
    if(state.view!=='wishlist'||wishlist!==snapshot)return;
    const slot=$('#price-alerts-slot');
    if(slot)slot.innerHTML=priceAlertsPanel(items,tools);
    for(const item of items){
      const el=document.querySelector(`[data-price-history="${CSS.escape(item.id)}"]`);
      if(!el)continue;
      const history=tools.priceHistorySummary(item.priceHistory);
      const alert=tools.evaluatePriceAlert(item);
      el.textContent=history?`Feed price £${history.latest.price.toFixed(2)}${history.latest.sizeMl?` · ${history.latest.sizeMl}ml`:''}${history.latestPerMl?` · £${history.latestPerMl.toFixed(2)}/ml`:''} at ${history.latest.retailer} · seen ${history.latest.observedAt}${history.count>1?` · lowest £${history.low.price.toFixed(2)}${history.isLowest&&history.ageDays===0?' (today)':''} · ${history.changeFromFirstPct>0?'+':''}${history.changeFromFirstPct}% since first seen at ${history.latest.retailer}`:''}${alert.state==='triggered'?' · alert: at your target or a sharp drop':''}`:'No feed price yet — alerts stay dormant until a retailer feed connects.';
    }
  }).catch(()=>{});
}
function renderWishlist() {
  const items=sortWishlist(wishlist);
  const top=items.filter(i=>i.priority==='top').length;
  const total=wishlistTotal(items),priced=items.filter(i=>i.price!==null).length;
  const observedLabel=wishlistObservedAt?new Date(wishlistObservedAt+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';
  $('#main').innerHTML=`<div class="view-enter">${intro('On your radar.','Scents you are watching, with last-seen prices and targets.','YOUR WISHLIST')}<div class="collection-toolbar">${items.length?`<div class="collection-summary"><span><b>${items.length}</b> on your list</span><span><b>${top}</b> top priority</span>${priced?`<span><b>£${total.toFixed(2)}</b> ${priced<items.length?`across ${priced} of ${items.length} priced`:'at observed prices'}</span>`:'<span><b>No prices</b> recorded yet</span>'}</div>`:''}<button class="button small" data-new-wishlist>Add a fragrance <span aria-hidden="true">+</span></button></div>${items.length?'<div id="price-alerts-slot"></div>':''}${items.length?'<div id="blind-buy-strip"></div>':''}${items.length?`<div class="grid collection-grid">${items.map(wishlistCard).join('')}</div>`:`<div class="empty"><h2>Nothing saved yet.</h2><p>Tap the bookmark on any scent to keep it here, or add a fragrance you are watching by hand.</p><div class="empty-actions"><button class="button small" data-go="explore">Explore scents ↗</button><button class="button outline small" data-new-wishlist>Add a fragrance <span aria-hidden="true">+</span></button></div></div>`}<p class="data-note">Typed prices are a snapshot${observedLabel?` seen ${observedLabel}`:''}, not live prices; feed history only ever comes from a connected retailer feed, never typed in. Target prices are yours to set — the wishlist never buys anything. Changes save on this device and are included in your backup.</p></div>`;
  if(items.length){blindBuyWishlist(items);fillPriceSlots(items);}
}
function wishlistCard(item) {
  const profile=item.catalogueId?findProfile(catalogue,item.catalogueId):null;
  const visual=profile||{id:item.catalogueId||item.id,name:item.name,brand:item.brand,concentration:item.concentration||'Variant to confirm',family:'Woody'};
  const notes=profile?notesOf(profile):[];
  const closest=profile&&!wishlistMatchesProfile(item,profile);
  const priceLine=item.price===null?'Price not recorded':`£${item.price.toFixed(2)}${item.size?` · ${esc(item.size)}`:''}${item.retailer?(item.retailerUrl?` · <a href="${esc(item.retailerUrl)}" target="_blank" rel="noopener noreferrer">${esc(item.retailer)} ↗</a>`:` · ${esc(item.retailer)}`):''}`;
  const historyLine=item.priceHistory?.length?'Feed price history loading…':'No feed price yet — alerts stay dormant until a retailer feed connects.';
  const targetLine=item.targetPrice===null?'No target price set':item.price===null?`Target £${item.targetPrice.toFixed(2)}`:item.targetPrice<item.price?`Target £${item.targetPrice.toFixed(2)} · £${(item.price-item.targetPrice).toFixed(2)} below the price you saw`:`Target £${item.targetPrice.toFixed(2)} · at or above the price you saw`;
  return `<article class="fragrance-card owned-card wishlist-card"><div class="art-wrap" style="--tint:${theme(visual)[0]}">${profile?`<button class="card-open" data-open="${esc(profile.id)}" aria-label="View ${esc(item.name)} by ${esc(item.brand)}">${bottle(visual)}</button>`:bottle(visual)}<span class="family-tag ${item.priority==='top'?'review-tag':''}">${item.priority==='top'?'Top priority':'Watching'}</span></div><div class="card-copy"><p class="card-brand">${esc(item.brand)}</p>${profile?`<button class="card-name" data-open="${esc(profile.id)}">${esc(item.name)}</button>`:`<span class="card-name">${esc(item.name)}</span>`}<p class="concentration">${esc(item.concentration||'Concentration to confirm')}</p>${closest?`<p class="wishlist-closest">Closest profile: ${esc(profile.brand)} ${esc(profile.name)} · ${esc(profile.concentration||'concentration not supplied')}</p>`:''}${notes.length?`<p class="card-notes">${esc(notes.slice(0,3).join(' · '))}</p>`:''}${item.gap?`<div class="tags"><span>${esc(gapLabels[item.gap])}</span></div>`:''}<div class="wishlist-price">${priceLine}</div>${item.priceNote?`<div class="wishlist-note">${esc(item.priceNote)}</div>`:''}<div class="wishlist-history" data-price-history="${esc(item.id)}">${historyLine}</div><div class="wishlist-target">${targetLine}</div>${profile?`<div data-blind-buy="${esc(item.id)}"></div>`:'<p class="hint">Link a catalogue profile in Edit for a blind-buy check.</p>'}<div class="card-bottom">${profile?`<button class="text-button" data-open="${esc(profile.id)}">View details</button>`:''}<button class="owned-edit" data-edit-wishlist="${esc(item.id)}">Edit <span aria-hidden="true">↗</span></button></div></div></article>`;
}
function editWishlist(id='') {
  let item=wishlist.find(i=>i.id===id)||{id:'',catalogueId:null,brand:'',name:'',concentration:'',retailer:'',retailerUrl:'',size:'',price:null,priceObserved:'',priceNote:'',gap:'',priority:'normal',targetPrice:null,note:''};
  const sorted=[...catalogue].sort((a,b)=>a.brand.localeCompare(b.brand)||a.name.localeCompare(b.name));
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>YOUR WISHLIST</span><button class="close-dialog" data-close aria-label="Close wishlist editor">×</button></div><div class="owned-form-wrap"><p class="eyebrow">${id?'MAKE IT YOURS':'A NEW SCENT TO WATCH'}</p><h2 id="dialog-title">${id?'The details you are watching.':'Add to your wishlist.'}</h2><form id="wishlist-form"><label class="form-field">Catalogue match<select id="wish-profile" aria-label="Catalogue match"><option value="">No catalogue match yet</option>${sorted.map(f=>`<option value="${esc(f.id)}" ${item.catalogueId===f.id?'selected':''}>${esc(f.brand)} — ${esc(f.name)} · ${esc(f.concentration||'concentration not supplied')}</option>`).join('')}</select><small>Choose the edition you want. Selecting a match fills the details below.</small></label><div class="form-columns"><label class="form-field">Brand<input id="wish-brand" required maxlength="120" value="${esc(item.brand)}" autocomplete="off"></label><label class="form-field">Name<input id="wish-name" required maxlength="120" value="${esc(item.name)}" autocomplete="off"></label><label class="form-field">Concentration<input id="wish-concentration" list="concentrations" maxlength="80" value="${esc(item.concentration)}" placeholder="As listed by the retailer"><datalist id="concentrations">${['Eau de Toilette','Eau de Parfum','Eau de Parfum Intense','Parfum','Parfum Intense','Extrait de Parfum','Absolu de Parfum','Elixir'].map(c=>`<option value="${c}"></option>`).join('')}</datalist></label><label class="form-field">Size<input id="wish-size" maxlength="80" value="${esc(item.size)}" placeholder="e.g. 100ml" autocomplete="off"></label><label class="form-field">Retailer<input id="wish-retailer" maxlength="120" value="${esc(item.retailer)}" autocomplete="off"></label><label class="form-field">Retailer link<input id="wish-retailer-url" type="url" maxlength="500" value="${esc(item.retailerUrl)}" placeholder="https://…" autocomplete="off"></label></div><div class="form-columns"><label class="form-field">Latest observed price (£)<input id="wish-price" type="number" min="0" step="0.01" inputmode="decimal" value="${item.price===null?'':item.price}"></label><label class="form-field">Target price (£)<input id="wish-target-price" type="number" min="0" step="0.01" inputmode="decimal" value="${item.targetPrice===null?'':item.targetPrice}"><small>The price you would buy at. Leave empty until you know it.</small></label><label class="form-field">Price seen on<input id="wish-price-observed" type="date" value="${esc(item.priceObserved)}"></label></div><label class="form-field">Price note<input id="wish-price-note" maxlength="300" value="${esc(item.priceNote)}" placeholder="e.g. Out of stock at Selfridges" autocomplete="off"></label><div class="form-columns"><label class="form-field">Gap it fills<select id="wish-gap" aria-label="Gap it fills">${selectOptions(gapOptions.map(([value])=>value),item.gap,'No gap tag',gapLabels)}</select></label><label class="form-field">Priority<select id="wish-priority" aria-label="Priority">${selectOptions(priorityOptions.map(([value])=>value),item.priority,'',priorityLabels)}</select></label></div><label class="form-field">Your note<textarea id="wish-note" aria-label="Your note" maxlength="2000" rows="3" placeholder="Why this one, or what to check…">${esc(item.note||'')}</textarea></label><p class="hint">Prices here are your own snapshot, not live. Feed price history is kept separately and is never typed in. The wishlist never buys anything. Changes stay on this browser.</p><div class="form-actions"><button class="button" type="submit">Save to your wishlist <span aria-hidden="true">↗</span></button>${id?`<button type="button" class="text-button remove-owned" data-remove-wishlist="${esc(id)}">Remove this entry</button>`:''}</div></form></div>`;
  const profileSelect=$('#wish-profile');
  profileSelect.addEventListener('change',()=>{
    const f=findProfile(catalogue,profileSelect.value);if(!f)return;
    $('#wish-brand').value=f.brand;$('#wish-name').value=f.name;$('#wish-concentration').value=f.concentration||'';
  });
  ['#wish-brand','#wish-name','#wish-concentration'].forEach(selector=>$(selector).addEventListener('input',()=>{profileSelect.value='';}));
  $('#wishlist-form').addEventListener('submit',event=>{
    event.preventDefault();
    const priceRaw=$('#wish-price').value.trim();
    const targetRaw=$('#wish-target-price').value.trim();
    const saved={...item,id:item.id||createWishlistId(profileSelect.value),catalogueId:profileSelect.value||null,brand:$('#wish-brand').value.trim(),name:$('#wish-name').value.trim(),concentration:$('#wish-concentration').value.trim(),retailer:$('#wish-retailer').value.trim(),retailerUrl:$('#wish-retailer-url').value.trim(),size:$('#wish-size').value.trim(),price:priceRaw===''?null:Number(priceRaw),priceObserved:$('#wish-price-observed').value,targetPrice:targetRaw===''?null:Number(targetRaw),priceNote:$('#wish-price-note').value.trim(),gap:$('#wish-gap').value,priority:$('#wish-priority').value,note:$('#wish-note').value.trim()};
    if(!validWishlistItem(saved)) {toast('Enter a brand and fragrance name, and check the price and link.');return;}
    const duplicate=wishlist.find(other=>other.id!==saved.id&&(saved.catalogueId?other.catalogueId===saved.catalogueId:other.brand.toLowerCase()===saved.brand.toLowerCase()&&other.name.toLowerCase()===saved.name.toLowerCase()&&other.concentration.toLowerCase()===saved.concentration.toLowerCase()));
    if(duplicate) {toast('That fragrance is already on your wishlist.');return;}
    undoWishlistState=[...wishlist];
    const i=wishlist.findIndex(other=>other.id===saved.id);
    if(i>=0)wishlist[i]=saved;else wishlist.push(saved);
    const stored=persistWishlist();$('#detail').close();render();
    toast(stored?'Your wishlist is saved on this browser.':'Saved for this visit; browser storage is unavailable.');
  });
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
}
function addWishlistProfile(id) {
  const f=findProfile(catalogue,id);if(!f)return;
  const existing=wishlistForProfile(wishlist,id,f.aliases);
  if(existing) {$('#detail').close();go('wishlist');return;}
  undoWishlistState=[...wishlist];wishlist.push(wishlistItemFromProfile(f));
  const stored=persistWishlist();$('#detail').close();render();toast(stored?'Added to your wishlist on this browser.':'Added for this visit; browser storage is unavailable.');
}
function removeWishlist(id) {
  undoWishlistState=[...wishlist];
  wishlist=wishlist.filter(item=>item.id!==id);
  const stored=persistWishlist();$('#detail').close();render();
  clearTimeout(toastTimer);$('#toast').innerHTML=(stored?'Wishlist entry removed.':'Removed for this visit; browser storage is unavailable.')+' <button data-undo-wishlist>Undo</button>';$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),7000);
}
function undoWishlist() {
  if(!undoWishlistState)return;wishlist=undoWishlistState;undoWishlistState=null;const stored=persistWishlist();render();toast(stored?'Your wishlist entry is restored.':'Restored for this visit; browser storage is unavailable.');
}
function recordVisual(record) {
  const profile=record.catalogueId?findProfile(catalogue,record.catalogueId):null;
  return profile || {id:record.photoId||record.id,name:record.name,brand:record.brand,concentration:record.concentration||'Variant to confirm',family:'Woody'};
}
function collectionCard(record) {
  const f=recordVisual(record), review=needsReview(record);
  const ready=pickProfiles().some(p=>p.id===f.id),demo=isDemoRecord(record);
  const label=demo?'Demo wardrobe':review?'To confirm':record.productType==='body_spray'?'Body spray':record.productType==='aftershave'?'Aftershave':'In your collection';
  return `<article class="fragrance-card owned-card"><div class="art-wrap" style="--tint:${theme(f)[0]}"><button class="card-open" data-owned-open="${esc(record.id)}" aria-label="View ${demo?'demo':'owned'} ${esc(record.name)} by ${esc(record.brand)}">${bottle(f)}</button><span class="family-tag ${review?'review-tag':''}">${label}</span></div><div class="card-copy"><p class="card-brand">${esc(record.brand)}</p><button class="card-name" data-owned-open="${esc(record.id)}">${esc(record.name)}</button><p class="concentration">${esc(record.concentration||'Concentration to confirm')}</p><div class="owned-groups">${groupsForRecord(record,catalogue).map(id=>`<span>${esc(Object.fromEntries(wearGroupOptions)[id])}</span>`).join('')}</div><div class="owned-status">${demo?'Demo bottle · not yours, never synced':record.productType!=='fragrance'?'Body & grooming · outside fragrance picks':review?'Check the exact edition on your bottle':ready?'✓ Ready for your daily picks':'Profile not linked yet'}</div><div class="card-bottom"><button class="text-button" data-owned-open="${esc(record.id)}">View details</button>${demo?`<button class="owned-edit" data-add-owned="${esc(record.catalogueId)}">Add to my collection <span aria-hidden="true">↗</span></button>`:`<button class="owned-edit" data-edit-owned="${esc(record.id)}">${review?'Confirm variant':'Edit'} <span aria-hidden="true">↗</span></button>`}</div></div>${record.productType==='fragrance'&&!demo?`<button class="text-button log-wear-card" data-log-wear="${esc(record.id)}">Wore today +</button>`:''}</article>`;
}
function openOwnedDetail(id) {
  const record=displayRecords().find(r=>r.id===id);if(!record)return;
  if(record.catalogueId && !needsReview(record)) {openDetail(record.catalogueId);return;}
  const visual=recordVisual(record);
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>YOUR COLLECTION · ${needsReview(record)?'VARIANT TO CONFIRM':'OWNED ENTRY'}</span><button class="close-dialog" data-close aria-label="Close collection details">×</button></div><div class="detail-top"><div class="detail-art" style="--tint:${theme(visual)[0]}">${bottle(visual)}</div><div class="detail-summary"><p class="card-brand">${esc(record.brand)}</p><h2 id="dialog-title">${esc(record.name)}</h2><div class="concentration">${esc(record.concentration||'Concentration not supplied')}</div><p>${esc(record.reviewNote || (record.productType==='fragrance'?'This bottle is in your collection. Its full scent profile has not been linked yet.':'This body or grooming product is kept separate from fragrance recommendations.'))}</p><button class="button small" data-edit-owned="${esc(id)}">${needsReview(record)?'Confirm exact variant':'Edit this entry'} <span aria-hidden="true">↗</span></button></div></div><div class="detail-body">${journalControls(record)}${record.note?`<div class="owned-source-note"><h3>Your import note</h3><p>${esc(record.note)}</p></div>`:''}<p class="detail-source">${record.sourceRows?.length?`From item${record.sourceRows.length>1?'s':''} ${record.sourceRows.join(', ')} in your supplied collection list.`:esc(record.sourceLabel||'Added by you on this browser.')} Confirmed, matched fragrances can appear in daily picks. Unconfirmed variants, body sprays and aftershave are kept outside those suggestions.</p></div>`;
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
}
function editOwned(id='',preselectedId='') {
  let record=ownedRecords().find(r=>r.id===id) || {id:'',name:'',brand:'',concentration:'',productType:'fragrance',variantStatus:'unconfirmed',catalogueId:null,note:''};
  if(preselectedId) {const f=findProfile(catalogue,preselectedId);if(f) record={...record,name:f.name,brand:f.brand,concentration:concentrationText(f),catalogueId:f.id,variantStatus:'confirmed'};}
  const candidates=new Set(record.variantCandidates||[]);
  const sorted=[...catalogue].sort((a,b)=>(candidates.has(a.id)?-1:0)-(candidates.has(b.id)?-1:0)||a.brand.localeCompare(b.brand)||a.name.localeCompare(b.name));
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>YOUR SCENT WARDROBE</span><button class="close-dialog" data-close aria-label="Close collection editor">×</button></div><div class="owned-form-wrap"><p class="eyebrow">${id?'MAKE IT YOURS':'A NEW DISCOVERY, NOW YOURS'}</p><h2 id="dialog-title">${id?'The details on your bottle.':'Add to your collection.'}</h2>${record.reviewNote?`<p class="form-guidance">${esc(record.reviewNote)}</p>`:''}<form id="owned-form"><label class="form-field">Exact catalogue match<select id="owned-profile" aria-label="Exact catalogue match"><option value="">Keep as a personal entry · no match yet</option>${sorted.map(f=>`<option value="${esc(f.id)}" ${record.catalogueId===f.id?'selected':''}>${candidates.has(f.id)?'Suggested · ':''}${esc(f.brand)} — ${esc(f.name)} · ${esc(concentrationText(f)||'concentration not supplied')}</option>`).join('')}</select><small>Choose only the edition and concentration that match your bottle. Selecting a match fills the details below.</small></label><div class="form-columns"><label class="form-field">Brand<input id="owned-brand" required maxlength="120" value="${esc(record.brand)}" autocomplete="off"></label><label class="form-field">Name<input id="owned-name" required maxlength="120" value="${esc(record.name)}" autocomplete="off"></label><label class="form-field">Product type<select id="owned-type" aria-label="Product type">${[['fragrance','Fragrance'],['body_spray','Body spray'],['aftershave','Aftershave lotion']].map(([value,label])=>`<option value="${value}" ${record.productType===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="form-field">Concentration / format<input id="owned-concentration" list="concentrations" maxlength="80" value="${esc(record.concentration)}" placeholder="As printed on your bottle"><datalist id="concentrations">${['Eau de Toilette','Eau de Parfum','Eau de Parfum Intense','Parfum','Parfum Intense','Extrait de Parfum','Elixir','Body spray','Aftershave lotion'].map(c=>`<option value="${c}"></option>`).join('')}</datalist></label></div><label class="form-field">Your note<textarea id="owned-note" aria-label="Your note" maxlength="2000" rows="3" placeholder="A favourite setting, storage note, or anything to check…">${esc(record.note||'')}</textarea></label><fieldset class="group-editor"><legend>Wearing groups</legend><p class="hint">Choose any that fit to organise My Collection. Daily picks use the linked profile’s specific weather and occasion tags.</p><div>${wearGroupOptions.map(([value,label])=>`<label><input type="checkbox" name="wear-group" value="${value}" ${groupsForRecord(record,catalogue).includes(value)?'checked':''}>${label}</label>`).join('')}</div></fieldset><label class="confirmation-check"><input id="owned-confirmed" type="checkbox" ${!needsReview(record)&&record.name?'checked':''}><span>These details match my bottle.</span></label><p class="hint">An unmatched entry can still be saved. Daily picks use confirmed fragrances with a linked scent profile. Changes stay on this browser.</p><div class="form-actions"><button class="button" type="submit">Save to My Collection <span aria-hidden="true">↗</span></button>${id?`<button type="button" class="text-button remove-owned" data-remove-owned="${esc(id)}">Remove this entry</button>`:''}</div></form></div>`;
  const profileSelect=$('#owned-profile');
  profileSelect.addEventListener('change',()=>{
    const f=findProfile(catalogue,profileSelect.value);if(!f)return;
    $('#owned-brand').value=f.brand;$('#owned-name').value=f.name;$('#owned-concentration').value=concentrationText(f);$('#owned-type').value='fragrance';$('#owned-confirmed').checked=true;
    const suggested=groupsForRecord({productType:'fragrance',catalogueId:f.id},catalogue);
    document.querySelectorAll('[name="wear-group"]').forEach(input=>{input.checked=suggested.includes(input.value);});
  });
  ['#owned-brand','#owned-name','#owned-concentration','#owned-type'].forEach(selector=>$(selector).addEventListener('input',()=>{profileSelect.value='';}));
  $('#owned-form').addEventListener('submit',event=>{
    event.preventDefault();
    const concentration=$('#owned-concentration').value.trim();
    const saved={...record,id:record.id||createRecordId(),brand:$('#owned-brand').value.trim(),name:$('#owned-name').value.trim(),concentration,productType:$('#owned-type').value,wearGroups:[...document.querySelectorAll('[name="wear-group"]:checked')].map(input=>input.value),variantStatus:$('#owned-confirmed').checked&&concentration?'confirmed':'unconfirmed',catalogueId:profileSelect.value||null,note:$('#owned-note').value.trim(),reviewNote:$('#owned-confirmed').checked&&concentration?'':'Confirm the exact name and concentration on your bottle.'};
    if(!validRecord(saved)) {toast('Enter a brand and fragrance name, rather than only spaces.');return;}
    if(duplicateRecord(saved,ownedRecords(),record.id,catalogue)) {toast('That exact fragrance is already in your collection.');return;}
    undoCollectionChanges=structuredClone(collectionChanges);
    if(collectionSeed.some(r=>r.id===saved.id)) {
      collectionChanges.bases[saved.id]=structuredClone(collectionSeed.find(r=>r.id===saved.id));
      collectionChanges.edits[saved.id]=saved;
    }
    else {const i=collectionChanges.added.findIndex(r=>r.id===saved.id);if(i>=0)collectionChanges.added[i]=saved;else collectionChanges.added.push(saved);}
    const stored=persistCollection();$('#detail').close();render();
    toast(stored?'Your collection entry is saved on this browser.':'Saved for this visit; browser storage is unavailable.');
  });
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
}
function addOwnedProfile(id) {
  const f=findProfile(catalogue,id);if(!f)return;
  if(isOwned(id)) {$('#detail').close();go('collection');return;}
  const pending=ownedRecords().filter(r=>needsReview(r)&&r.variantCandidates?.includes(id));
  if(pending.length===1) {editOwned(pending[0].id,id);return;}
  const record={id:createRecordId(),name:f.name,brand:f.brand,concentration:concentrationText(f),productType:'fragrance',variantStatus:'confirmed',catalogueId:f.id,note:'',sourceRows:[]};
  if(duplicateRecord(record,ownedRecords(),'',catalogue)) {toast('That exact fragrance is already in your collection.');return;}
  const wasDemo=isDemoProfile(id);
  undoCollectionChanges=structuredClone(collectionChanges);collectionChanges.added.push(record);
  const stored=persistCollection();$('#detail').close();render();toast(stored?(wasDemo?'Added to My Collection — its demo twin has left the shelf.':'Added to My Collection on this browser.'):'Added for this visit; browser storage is unavailable.');
}
function removeOwned(id) {
  undoCollectionChanges=structuredClone(collectionChanges);
  collectionChanges.removed=[...new Set([...collectionChanges.removed,id])];
  const stored=persistCollection();$('#detail').close();render();
  clearTimeout(toastTimer);$('#toast').innerHTML=(stored?'Entry removed.':'Removed for this visit; browser storage is unavailable.')+' <button data-undo-owned>Undo</button>';$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),7000);
}
function undoOwned() {
  if(!undoCollectionChanges)return;collectionChanges=undoCollectionChanges;undoCollectionChanges=null;const stored=persistCollection();render();toast(stored?'Your collection entry is restored.':'Restored for this visit; browser storage is unavailable.');
}
function demoBanner() {
  const demo=demoWardrobeRecords();
  if(demo.length)return `<section class="demo-wardrobe" aria-label="Demo wardrobe"><div><p class="eyebrow">DEMO WARDROBE</p><h2>${demoWardrobeLabel}.</h2><p>${demo.length} bottles generated from the catalogue so daily picks and layering have something to work with. They are not added to your collection, journal or wishlist, and they never sync or appear in backups. Add your own bottles and each demo twin leaves; clear the shelf whenever you like.</p></div><div class="demo-actions"><button class="button small" data-demo-replace>Replace with my bottles</button><button class="button outline small" data-demo-clear>Clear demo</button></div></section>`;
  if(!ownedRecords().length&&demoState?.status!=='cleared')return `<section class="demo-wardrobe" aria-label="Demo wardrobe"><div><p class="eyebrow">NEW HERE?</p><h2>Try a demo wardrobe.</h2><p>Twelve bottles generated from the catalogue — a spread of families and seasons — so you can see daily picks and layering straight away. Clearly labelled, one tap to clear, and never synced or exported. Or add your first bottle above.</p></div><div class="demo-actions"><button class="button small" data-demo-try>Try a demo wardrobe</button></div></section>`;
  return '';
}
function tryDemoWardrobe() {
  const photoIds=new Set(Object.entries(photos).filter(([,photo])=>photo?.path).map(([id])=>id));
  demoState=activateDemoState(catalogue,{photoIds,excludeIds:new Set(ownedRecords().map(record=>record.catalogueId).filter(Boolean))});
  const stored=persistDemoState();if($('#detail').open)$('#detail').close();render();
  toast(stored?'Demo wardrobe ready — not your bottles, and it never syncs.':'Demo wardrobe ready for this visit; browser storage is unavailable.');
}
function clearDemoWardrobe() { const previousDemo=demoState;
  demoState=clearedDemoState();persistDemoState();if($('#detail').open)$('#detail').close();render();
  clearTimeout(toastTimer);const toastEl=$('#toast');toastEl.innerHTML='Demo wardrobe cleared. Your own bottles are untouched. <button type="button" data-undo-demo>Undo</button>';toastEl.classList.add('show');toastTimer=setTimeout(()=>toastEl.classList.remove('show'),8000);toastEl.querySelector('[data-undo-demo]').addEventListener('click',()=>{demoState=previousDemo;persistDemoState();render();toast('Demo wardrobe restored.');});
}
function replaceDemoWardrobe() {
  if($('#detail').open)$('#detail').close();
  if(state.view!=='collection')go('collection');
  const paste=document.querySelector('[data-bulk-import]');
  if(paste){paste.click();return;}
  editOwned();
  toast('Add your bottles one by one for now — each demo twin leaves as its real bottle arrives.');
}
let bulkRows=[],bulkTools=null,bulkReport=null;
const loadBulk=()=>bulkTools?Promise.resolve(bulkTools):import('./bulk-import.mjs').then(m=>(bulkTools=m));
const bulkStatusLabel={strong:'Strong match',check:'Check this match',weak:'No confident match',unmatched:'No match found',duplicate:'Already in your collection'};
function openBulkImport() {
  bulkRows=[];loadBulk().catch(()=>{});
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>YOUR SCENT WARDROBE</span><button class="close-dialog" data-close aria-label="Close bulk import">×</button></div><div class="owned-form-wrap"><p class="eyebrow">REBUILD YOUR WARDROBE</p><h2 id="dialog-title">Paste your list.</h2><p class="form-guidance">One fragrance per line — for example, names copied from your own Fragrantica or Parfumo shelf. Nothing is fetched from those sites; matching happens on this device against the Sillage catalogue, and nothing is added until you review and confirm.</p><form id="bulk-form"><label class="form-field">Your fragrances<textarea id="bulk-text" rows="9" maxlength="30000" placeholder="Dior Sauvage EDT&#10;Bleu de Chanel&#10;Creed Aventus" aria-label="Paste fragrance names, one per line"></textarea><small>Brand and name work best. Concentration (EDT, EDP, Parfum) helps tell variants apart.</small></label><button class="button">Match my list</button><p id="bulk-error" role="status"></p></form><div id="bulk-preview"></div></div>`;
  $('#bulk-form').addEventListener('submit',async event=>{event.preventDefault();
    const {matchPastedList,pastedListReport}=await loadBulk();
    bulkReport=pastedListReport($('#bulk-text').value);
    bulkRows=matchPastedList($('#bulk-text').value,catalogue,ownedRecords());
    if(!bulkRows.length){$('#bulk-error').textContent=bulkReport.tooLong?'That line is too long to match — one fragrance per line, brand and name only.':'Paste at least one fragrance name, one per line.';return;}
    $('#bulk-error').textContent='';renderBulkPreview();
  });
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;$('#bulk-text').focus();
}
function renderBulkPreview() {
  const counts={strong:0,check:0,weak:0,unmatched:0,duplicate:0};
  for(const row of bulkRows)counts[row.status]++;
  const summary=[counts.strong?`${counts.strong} strong`:null,counts.check?`${counts.check} to check`:null,(counts.weak+counts.unmatched)?`${counts.weak+counts.unmatched} without a confident match`:null,counts.duplicate?`${counts.duplicate} already yours`:null].filter(Boolean).join(' · ');
  const dropped=bulkReport&&(bulkReport.overLimit||bulkReport.tooLong)?` ${[bulkReport.overLimit?`${bulkReport.overLimit} lines past the 300-line limit were not matched`:null,bulkReport.tooLong?`${bulkReport.tooLong} over-long line${bulkReport.tooLong===1?' was':'s were'} skipped`:null].filter(Boolean).join('; ')} — paste the rest in a second round.` :'';
  const rowHtml=row=>{
    const options=[...row.alternatives.map(a=>`<option value="${esc(a.profileId)}" ${row.profileId===a.profileId?'selected':''}>${esc(a.label)} · ${a.confidence}%</option>`),
      `<option value="personal" ${!row.profileId?'selected':''}>Add as a personal entry · no catalogue match</option>`,
      `<option value="skip">Skip this line</option>`].join('');
    return `<div class="bulk-row"><label class="bulk-check"><input type="checkbox" data-bulk-check="${row.index}" ${row.selectedByDefault?'checked':''} aria-label="Add ${esc(row.line)}"><span><b>${esc(row.line)}</b><small class="bulk-status bulk-status-${row.status}">${bulkStatusLabel[row.status]}${row.confidence?` · ${row.confidence}%`:''}</small></span></label><select data-bulk-choice="${row.index}" aria-label="Match for ${esc(row.line)}">${options}</select></div>`;
  };
  $('#bulk-preview').innerHTML=`<div class="bulk-preview-head"><h3>Review before anything is added</h3><p role="status">${esc(summary)}.${esc(dropped)} Only ticked rows are added; untick or change any match.</p></div><div class="bulk-rows">${bulkRows.map(rowHtml).join('')}</div><div class="form-actions"><button class="button" id="bulk-confirm">Add ticked fragrances</button><button class="text-button" data-close>Cancel</button></div><p id="bulk-result" role="status"></p>`;
  const updateConfirm=()=>{const n=document.querySelectorAll('[data-bulk-check]:checked').length;$('#bulk-confirm').textContent=n?`Add ${n} fragrance${n===1?'':'s'}`:'Add ticked fragrances';$('#bulk-confirm').disabled=!n;};
  document.querySelectorAll('[data-bulk-check]').forEach(box=>box.addEventListener('change',updateConfirm));
  document.querySelectorAll('[data-bulk-choice]').forEach(select=>select.addEventListener('change',()=>{
    const box=document.querySelector(`[data-bulk-check="${select.dataset.bulkChoice}"]`);
    if(select.value==='skip')box.checked=false;updateConfirm();
  }));
  updateConfirm();
  $('#bulk-confirm').addEventListener('click',async ()=>{
    const selections=bulkRows.filter(row=>document.querySelector(`[data-bulk-check="${row.index}"]`)?.checked)
      .map(row=>({row,choice:document.querySelector(`[data-bulk-choice="${row.index}"]`)?.value||'skip'}));
    const {records,skipped}=(await loadBulk()).recordsFromSelection(selections,catalogue,ownedRecords());
    if(!records.length){$('#bulk-result').textContent='Nothing was added — every ticked row was a duplicate or skipped.';return;}
    undoCollectionChanges=structuredClone(collectionChanges);
    collectionChanges.added.push(...records);
    const stored=persistCollection();$('#detail').close();render();
    clearTimeout(toastTimer);$('#toast').innerHTML=`${records.length} fragrance${records.length===1?'':'s'} added${skipped.length?`, ${skipped.length} skipped`:''}${stored?'':'; browser storage is unavailable'}. <button data-undo-owned>Undo</button>`;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),7000);
  });
  $('#bulk-preview').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
let noteQuery='', selectedNote='', noteLimit=12;
const tierLabels={top:'in the opening',middle:'in the heart',base:'in the dry-down',flat:'listed, position not given'};
function renderNotesExplorer() {
  return `<section class="notes-explorer" id="notes-explorer" aria-labelledby="notes-title"><div class="notes-head"><div><p class="eyebrow">NOTES EXPLORER</p><h2 id="notes-title">Follow a note.</h2><p>Every note in the catalogue, counted from the profiles themselves. Pick one to see the scents built around it, deepest first.</p></div><div class="search-wrap notes-search">${icon('search')}<input id="note-search" type="search" placeholder="Search notes…" aria-label="Search notes" value="${esc(noteQuery)}"></div></div><div id="notes-results"></div></section>`;
}
function renderNotesResults() {
  const container=$('#notes-results');if(!container)return;
  const notes=noteCatalogue(catalogue,{query:noteQuery,limit:36});
  const total=noteCatalogue(catalogue).length;
  const chips=notes.length?`<div class="note-explorer-chips">${notes.map(n=>`<button class="chip ${noteKey(selectedNote)===n.key?'selected':''}" aria-pressed="${noteKey(selectedNote)===n.key}" data-note-open="${esc(n.note)}" ${chipMotif(n.note)}${esc(n.note)} <span class="note-count">${n.count}</span></button>`).join('')}</div>`:`<div class="empty"><h2>No note matches “${esc(noteQuery)}”.</h2><p>Try a shorter spelling, or clear the search to browse all ${total} notes.</p><button class="button outline small" data-note-clear-search>Clear note search</button></div>`;
  let detail='';
  if(selectedNote){
    const summary=noteCatalogue(catalogue).find(n=>n.key===noteKey(selectedNote));
    const scents=scentsWithNote(catalogue,selectedNote);
    if(summary&&scents.length){
      const related=relatedNotes(catalogue,selectedNote);
      const tierLine=[['base','dry-down'],['middle','heart'],['top','opening']].filter(([tier])=>summary.tiers[tier]).map(([tier,label])=>`${summary.tiers[tier]} in the ${label}`).concat(summary.tiers.flat?`${summary.tiers.flat} with no position given`:[]).join(' · ');
      detail=`<div class="note-detail"><div class="note-detail-head"><span class="note-detail-motif" data-accord="${accordForNote(summary.note)||'none'}">${accordMotifSvg(accordForNote(summary.note)||'none')}</span><div><h3>${esc(summary.note)}</h3><p role="status">${summary.count} ${summary.count===1?'scent carries':'scents carry'} ${esc(summary.note.toLowerCase())} · ${esc(tierLine)}${summary.families.length?` · mostly ${esc(summary.families.map(f=>f.label==='Oriental'?'Amber':f.label).join(', '))}`:''}</p></div><button class="text-button" data-note-clear>Clear note ×</button></div>${related.length?`<p class="note-related-label">Often alongside</p><div class="note-explorer-chips">${related.map(n=>`<button class="chip" data-note-open="${esc(n.note)}" ${chipMotif(n.note)}${esc(n.note)} <span class="note-count">${n.count}</span></button>`).join('')}</div>`:''}${(()=>{const tiers=[['top','Opening',summary.tiers.top],['middle','Heart',summary.tiers.middle],['base','Dry-down',summary.tiers.base],['flat','Position not given',summary.tiers.flat]];const total=tiers.reduce((sum,[,,count])=>sum+count,0);return total?`<div class="tier-bar" role="img" aria-label="Where ${esc(summary.note)} sits: ${tiers.map(([,label,count])=>`${count} ${label.toLowerCase()}`).join(', ')}">${tiers.filter(([,,count])=>count).map(([tier,,count])=>`<i class="tb-${tier}" style="width:${(count/total*100).toFixed(1)}%"></i>`).join('')}</div><p class="tier-bar-legend">${tiers.map(([,label,count])=>`<span><b>${label}</b> ${count}</span>`).join('')}<span>counted from listed pyramids; a scent can list a note in more than one stage</span></p>`:''})()}<div class="similar-grid note-scents">${scents.slice(0,noteLimit).map(({profile:f,tier})=>`<button class="similar-card" data-open="${esc(f.id)}" aria-label="View ${esc(f.brand)} ${esc(f.name)}"><span class="similar-art" style="--tint:${theme(f)[0]}">${bottle(f)}</span><span class="similar-copy"><span class="card-brand">${esc(f.brand)}</span><span class="similar-name">${esc(f.name)}</span>${editionLine(f)?`<span class="concentration">${esc(editionLine(f))}</span>`:''}<span class="similar-reason">${esc(summary.note)} ${tierLabels[tier]} · ${esc(f.family==='Oriental'?'Amber':f.family)}</span>${isOwned(f.id)?'<span class="owned-tag">In your collection</span>':isDemoProfile(f.id)?'<span class="owned-tag">In demo wardrobe</span>':''}</span></button>`).join('')}</div>${scents.length>noteLimit?`<div class="load-more"><button class="button outline" data-note-more>More ${esc(summary.note.toLowerCase())} scents <span>${Math.min(12,scents.length-noteLimit)} more ↓</span></button></div>`:''}</div>`;
    }
  }
  container.innerHTML=`<p class="results-heading" role="status"><span><b>${noteQuery?notes.length:total}</b> ${noteQuery?'matching notes':'notes in the catalogue'}${noteQuery&&notes.length===36?' · showing the 36 most common':''}</span><span>Counts are scents carrying the note.</span></p>${chips}${detail}`;
}
function openNote(note) {
  selectedNote=note;noteLimit=12;
  if($('#detail').open)$('#detail').close();
  if(state.view!=='explore')go('explore');else renderNotesResults();
  document.querySelector('#notes-explorer')?.scrollIntoView({block:'start'});
}
// Facet counts are computed under the other active filters, never
// cached catalogue-wide: a cached "Afnan (54)" beside a "dior"
// search promised 54 scents and delivered none.
const facets=()=>facetOptions(catalogue,searchFiltersFromState(),searchContext());
let facetRefreshTimer=null;
function refreshFacetCounts() {
  clearTimeout(facetRefreshTimer);
  facetRefreshTimer=setTimeout(()=>{
    if(!$('#filter-brand'))return;
    const options=facets();
    const rowsByField={brand:options.brands,family:options.families,
      concentration:options.concentrations,season:options.seasons,
      timeOfDay:options.timeOfDay,vibe:options.vibes,
      accord:options.accords,excludeAccord:options.accords};
    for(const [field,rows] of Object.entries(rowsByField)) {
      const select=$(`#filter-${field}`);if(!select)continue;
      const counts=new Map(rows.map(row=>[row.value,row.count]));
      // Labels only: rebuilding or reordering options under an open
      // select would move the value the user is about to pick.
      for(const option of select.options) {
        if(option.value&&counts.has(option.value)) {
          option.textContent=`${option.value==='Oriental'?'Amber':option.value} (${counts.get(option.value)})`;
        }
      }
    }
  },250);
}
const one=value=>value?[value]:[];
function searchFiltersFromState(overrides={}) {
  return {query:state.query,notes:state.notes,noteMode:state.noteMode,noteTier:state.noteTier,
    accords:one(state.accord),excludeAccords:one(state.excludeAccord),
    excludeNotes:state.excludeNotes.split(',').map(note=>note.trim()).filter(Boolean),
    weather:one(state.weather),occasions:one(state.occasion),brands:one(state.brand),families:one(state.family),
    concentrations:one(state.concentration),seasons:one(state.season),timeOfDay:one(state.timeOfDay),
    vibes:one(state.vibe),minLongevity:state.minLongevity,minSillage:state.minSillage,
    shelf:state.shelf,verdict:state.verdict,yearFrom:state.yearFrom,yearTo:state.yearTo,
    category:state.category,sort:state.sort,...overrides};
}
const searchContext=()=>({saved:state.saved,curated,verdicts,
  ownedIds:new Set(ownedRecords().map(record=>record.catalogueId).filter(Boolean)),
  wishlistIds:new Set(wishlist.map(item=>item.catalogueId).filter(Boolean))});
const currentFilterCount=()=>activeFilterCount(searchFiltersFromState());
const advancedActive=()=>currentFilterCount()-state.notes.length-!!state.weather-!!state.occasion-!!state.noteTier;
const facetSelect=(field,label,rows,current,placeholder)=>plainSelect(field,label,
  rows.map(row=>[row.value,`${row.value==='Oriental'?'Amber':row.value} (${row.count})`]),current,placeholder);
function plainSelect(field,label,options,current,placeholder) {
  return `<div class="filter-field"><label for="filter-${field}">${label}</label><select id="filter-${field}" data-filter="${field}">${placeholder?`<option value="">${placeholder}</option>`:''}${options.map(([value,text])=>`<option value="${esc(value)}" ${current===value?'selected':''}>${esc(text)}</option>`).join('')}</select></div>`;
}
function advancedFilters() {
  const options=facets(),active=advancedActive();
  return `<details class="advanced-filters" ${active?'open':''}><summary>Advanced filters${active?` (${active} active)`:''}</summary>
  ${facetSelect('brand','Brand',options.brands,state.brand,'Any brand')}
  ${facetSelect('family','Family',options.families,state.family,'Any family')}
  ${facetSelect('concentration','Concentration',options.concentrations,state.concentration,'Any concentration')}
  ${facetSelect('season','Season',options.seasons,state.season,'Any season')}
  ${facetSelect('timeOfDay','Time of day',options.timeOfDay,state.timeOfDay,'Any time')}
  ${facetSelect('vibe','Vibe',options.vibes,state.vibe,'Any vibe')}
  ${facetSelect('accord','Accord',options.accords,state.accord,'Any accord')}
  ${facetSelect('excludeAccord','Exclude accord',options.accords,state.excludeAccord,'None')}
  ${plainSelect('minLongevity','Longevity at least',strengthLevels.map(level=>[level,level]),state.minLongevity,'Any longevity')}
  ${plainSelect('minSillage','Trail at least',strengthLevels.map(level=>[level,level]),state.minSillage,'Any trail')}
  ${plainSelect('shelf','On my shelf',[['all','Whole catalogue'],['owned','In my collection'],['not-owned','Not in my collection'],['wishlist','On my wishlist'],['saved','Saved discoveries']],state.shelf,'')}
  ${plainSelect('verdict','My verdict',[['','Any verdict'],['any','Has a verdict'],['none','No verdict yet'],...verdictOptions],state.verdict,'')}
  <div class="filter-field"><label for="filter-excludeNotes">Exclude notes</label><input id="filter-excludeNotes" data-filter="excludeNotes" type="text" placeholder="e.g. Oud, Musk" value="${esc(state.excludeNotes)}"><p class="hint">Comma-separated; matching scents are hidden.</p></div>
  <div class="filter-years"><div class="filter-field"><label for="filter-yearFrom">Year from</label><input id="filter-yearFrom" data-filter="yearFrom" type="number" inputmode="numeric" min="1900" max="2100" placeholder="2010" value="${esc(state.yearFrom)}"></div><div class="filter-field"><label for="filter-yearTo">Year to</label><input id="filter-yearTo" data-filter="yearTo" type="number" inputmode="numeric" min="1900" max="2100" placeholder="2026" value="${esc(state.yearTo)}"></div></div>
  <p class="hint">Launch year is known for ${catalogue.filter(f=>f.year).length.toLocaleString('en-GB')} of ${catalogue.length.toLocaleString('en-GB')} scents and concentration is stated for ${catalogue.filter(f=>f.concentration).length.toLocaleString('en-GB')}; a year or concentration filter hides the rest rather than guessing. Every section must match. Main accord: a fifth or more of the computed profile.</p></details>`;
}
function renderExplorer() {
  const activeFilters=currentFilterCount();
  $('#main').innerHTML=`<div class="view-enter">${intro('A scent for every setting.','Follow a note, find your mood, or let the day decide.')}<section class="scene-banner" aria-label="Discover recommendations"><div class="scene-copy"><p class="eyebrow">A LITTLE DIRECTION</p><h2>What does today smell like?</h2><p>Find a fragrance that fits your plans.</p></div><svg class="scene-art" viewBox="0 0 400 290" aria-hidden="true"><g fill="none" stroke="#c6b48b" stroke-width=".6"><ellipse cx="220" cy="154" rx="145" ry="76" transform="rotate(-30 220 154)"/><ellipse cx="220" cy="154" rx="130" ry="65" transform="rotate(-30 220 154)"/><ellipse cx="220" cy="154" rx="112" ry="54" transform="rotate(-30 220 154)"/><path d="M60 267C145 181 202 112 313 47M150 169q-19-42 9-70 21 39-9 70M194 127q20-39 56-34-16 33-56 34M225 98q-10-31 11-52 11 29-11 52M115 210q34-33 64-13-28 22-64 13"/></g></svg><div class="scene-action"><div class="scene-context">${icon('sun')}<span>${esc(state.context.weather)} weather</span><span>·</span><span>${esc(state.context.occasion)}</span></div><button class="button light" data-go="recommend">Find my scent <span aria-hidden="true">↗</span></button></div></section>${renderScentOfDay()}${renderNotesExplorer()}<div class="library-layout"><aside class="filters" id="filters" aria-label="Fragrance filters"><div class="filter-title"><span>Refine your search</span><button class="text-button" data-reset>Reset</button></div><section class="filter-section"><h3>Notes to follow</h3><div class="note-chips">${popularNotes.map(n=>`<button class="chip ${state.notes.includes(n)?'selected':''}" aria-pressed="${state.notes.includes(n)}" data-note="${n}">${n}</button>`).join('')}</div><div class="note-mode" role="group" aria-label="Note matching">${[['any','Any note'],['all','All notes']].map(([value,label])=>`<button class="chip ${state.noteMode===value?'selected':''}" aria-pressed="${state.noteMode===value}" data-note-mode="${value}">${label}</button>`).join('')}</div><div class="note-mode note-chips" role="group" aria-label="Note position">${[['','Anywhere'],...noteTiers].map(([value,label])=>`<button class="chip ${state.noteTier===value?'selected':''}" aria-pressed="${state.noteTier===value}" data-note-tier="${value}">${label}</button>`).join('')}</div><p class="hint">${state.noteMode==='all'?'A scent must carry every selected note. Closest matches appear when few do.':'Matches any selected note.'}</p></section><section class="filter-section"><h3><label for="weather-filter">Weather</label></h3><select id="weather-filter">${selectOptions(weathers,state.weather,'Any weather',weatherLabels)}</select></section><section class="filter-section"><h3><label for="occasion-filter">Occasion</label></h3><select id="occasion-filter">${selectOptions(occasions,state.occasion,'Any occasion')}</select></section>${advancedFilters()}<button class="button outline small apply-filters" data-apply-filters>Show results ↓</button><div class="filter-note">${icon('leaf')}Go by feel.<br>Weather and occasion tags are estimated for most profiles — a guide, not a measurement. Your own taste comes first.</div></aside><section class="library" aria-label="Fragrance catalogue"><div class="search-row"><div class="search-wrap">${icon('search')}<input id="search" type="search" placeholder="Search a scent, brand or note…" aria-label="Search fragrances" value="${esc(state.query)}"></div><button class="mobile-filter" aria-expanded="false" aria-controls="filters" id="filter-toggle">${icon('sliders')}Filters${activeFilters?` (${activeFilters})`:''}</button><label class="sort-wrap" for="sort"><span>Sort by</span><select id="sort" aria-label="Sort by">${sortOptions.map(([value,label])=>`<option value="${value}" ${state.sort===value?'selected':''}>${label}</option>`).join('')}</select></label></div><div class="category-row" role="group" aria-label="Scent family">${categoryLabels.map(([id,label])=>`<button class="category ${state.category===id?'active':''}" aria-pressed="${state.category===id}" data-category="${id}">${label}${id==='saved'?` <span id="saved-count"${state.saved.length?'':' hidden'}>${state.saved.length}</span>`:''}</button>`).join('')}</div><div id="results"></div><p class="data-note">Catalogue entries, not an ownership list. ${photosLoaded?`${Object.values(photos).filter(photo=>photo?.path).length.toLocaleString('en-GB')} of ${catalogue.length.toLocaleString('en-GB')} scents carry a credited bottle photo — licence recorded where known, credits in the data notice; the rest show a designed monogram tile, never a stand-in bottle.`:'Bottle photos could not be loaded just now; every scent shows its designed monogram tile until a refresh.'}<br>Wearing guidance (weather, occasion, strength) is estimated for most profiles and labelled “estimated” on each profile; performance varies by wearer. Hollow dots on a card mean that note stage was not supplied.</p></section></div></div>`;
  $('#search').addEventListener('input',e=>{state.query=e.target.value;state.limit=12;renderResults();});
  $('#note-search').addEventListener('input',e=>{noteQuery=e.target.value;renderNotesResults();});
  renderNotesResults();
  $('#weather-filter').addEventListener('change',e=>{state.weather=e.target.value;state.limit=12;renderResults();});
  $('#occasion-filter').addEventListener('change',e=>{state.occasion=e.target.value;state.limit=12;renderResults();});
  $('#sort').addEventListener('change',e=>{state.sort=e.target.value;renderResults();const rankSorts=['popularity','accord','longevity','sillage'];if(rankSorts.includes(state.sort))loadCatalogueDetails().then(()=>{if(state.view==='explore'&&rankSorts.includes(state.sort))renderResults();});});
  document.querySelectorAll('[data-filter]').forEach(control=>control.addEventListener(control.tagName==='SELECT'?'change':'input',e=>{state[e.target.dataset.filter]=e.target.value;state.limit=12;renderResults();}));
  $('#filter-toggle').addEventListener('click',()=>{const open=$('#filters').classList.toggle('open');$('#filter-toggle').setAttribute('aria-expanded',open);});
  positionFilters();
  renderResults();
}
const phoneLayout=window.matchMedia('(max-width:600px)');
function positionFilters() {
  const filters=$('#filters'),library=$('.library');if(!filters||!library)return;
  if(phoneLayout.matches)library.insertBefore(filters,$('.library>.category-row'));
  else $('.library-layout').insertBefore(filters,library);
}
phoneLayout.addEventListener('change',positionFilters);
function orderedResults() {
  return searchCatalogue(catalogue,searchFiltersFromState(),searchContext());
}
function closestSection(values) {
  if(state.noteMode!=='all'||state.notes.length<2||values.length>=6)return '';
  const pool=searchCatalogue(catalogue,searchFiltersFromState({notes:[],noteMode:'any',sort:'curated'}),searchContext());
  const closest=closestNoteMatches(pool,state.notes,{limit:6,excludeIds:values.map(f=>f.id),noteTier:state.noteTier});
  if(!closest.length)return '';
  return `<section class="closest-matches" aria-label="Closest note matches"><div class="results-heading"><span><b>Closest note matches</b></span><span>Few scents carry all these notes together — these come nearest.</span></div><div class="grid">${closest.map(row=>`<div class="closest-item">${card(row.profile)}<p class="closest-line">Matches ${esc(row.matched.join(' · '))} (${row.matchedCount} of ${row.total})${row.missing.length?` — missing ${esc(row.missing.join(' · '))}`:''}</p></div>`).join('')}</div></section>`;
}
function renderResults() {
  const values=orderedResults();
  const count=currentFilterCount();
  if($('#filter-toggle')) $('#filter-toggle').innerHTML=`${icon('sliders')}Filters${count?` (${count})`:''}`;
  const narrowed=state.query||count||state.category!=='all';
  $('#results').innerHTML=`<div class="results-heading" role="status" aria-live="polite"><span><b>${values.length.toLocaleString('en-GB')}</b> ${values.length===1?'fragrance':'fragrances'}${narrowed?' found':' to discover'}</span><span>${state.category==='saved'?'Your saved discoveries':'A world of notes. One good place to start.'}</span>${state.query&&values.length&&values.length<=3?'<span id="suggest-slot"></span>':''}</div><div class="grid">${values.length?values.slice(0,state.limit).map(f=>{const why=matchExplanation(f,searchFiltersFromState());return why?`<div class="closest-item">${card(f)}<p class="closest-line">Matches: ${esc(why)}</p></div>`:card(f);}).join(''):`<div class="empty"><h2>${state.category==='saved'&&!state.saved.length?'Your next discovery belongs here.':state.query?`No match for “${esc(state.query)}”.`:'No scents in this setting.'}</h2><p>${state.category==='saved'&&!state.saved.length?'Tap a bookmark on any fragrance to save it for later.':state.query?(count||state.category!=='all')?'Your filters may be hiding it — clear one to see every match.':'It may be unlisted, or under a different name. You can add it yourself — it takes a moment.':'Try another note, clear an advanced filter, or broaden the search.'}</p><div class="empty-actions"><button class="button outline small" data-reset>${state.category==='saved'&&!state.saved.length?'Explore the catalogue':'Clear all filters'} <span aria-hidden="true">↗</span></button><span id="suggest-slot"></span>${state.query?'<button class="button small" data-new-owned>Add it manually <span aria-hidden="true">+</span></button>':''}</div></div>`}</div>${values.length>state.limit?`<div class="load-more"><button class="button outline" id="load-more">Explore more scents <span>${Math.min(12,values.length-state.limit)} more ↓</span></button></div>`:''}${closestSection(values)}`;
  $('#load-more')?.addEventListener('click',()=>{state.limit+=12;renderResults();});
  refreshFacetCounts();
  // A typo can return a few wrong hits ("sovage" finds lovage), so
  // offer the correction beside near-empty results, not only at zero.
  if(values.length<=3&&state.query){const asked=state.query;import('./search-suggest.mjs').then(m=>{const slot=$('#suggest-slot');if(slot&&state.query===asked)slot.innerHTML=m.suggestionsHtml(catalogue,asked,esc);}).catch(()=>{});}
}
function card(f) {
  // One note per listed stage first, then fill from the remaining notes:
  // a flat key-note list (191 profiles) or a two-stage pyramid used to
  // show a single note on the card while full pyramids showed three.
  const staged=[f.topNotes[0],f.middleNotes[0],f.baseNotes[0]].filter(Boolean);
  // Canonical-note de-duplication: Cedar and Cedarwood are one slot.
  const cardNotes=[...new Map([...staged,...notesOf(f)].filter(Boolean)
    .map(note=>[noteKey(note),note])).values()].slice(0,3);
  const conc=concentrationText(f);
  return `<article class="fragrance-card"><div class="art-wrap" style="--tint:${theme(f)[0]}"><button class="card-open" data-open="${f.id}" aria-label="Explore ${esc(f.name)}${conc?` ${esc(conc)}`:''} by ${esc(f.brand)}">${bottle(f,false,true)}</button><span class="family-tag">${esc(f.family==='Oriental'?'Amber':f.family)}</span>${verdictTag(f)}<button class="save-button ${isSaved(f)?'saved':''}" data-save="${f.id}" aria-label="${isSaved(f)?'Unsave':'Save'} ${esc(f.name)}${conc?` ${esc(conc)}`:''}" aria-pressed="${isSaved(f)}">${icon('bookmark')}</button></div><div class="card-copy"><p class="card-brand">${esc(f.brand)}</p><button class="card-name" data-open="${f.id}">${esc(f.name)}</button>${conc?`<p class="concentration">${esc(conc)}</p>`:''}<p class="card-notes">${journeyDots(f)}${esc(cardNotes.join(' · ')||'Notes not supplied')}</p><div class="card-bottom"><span class="card-context">${esc(f.weather.slice(0,2).join(' / '))}</span>${compareToggle(f)}</div></div></article>`;
}
function compareToggle(f) {return `<button class="compare-toggle" data-compare="${f.id}" aria-label="${state.compare.includes(f.id)?'Remove':'Compare'} ${esc(f.name)}${state.compare.includes(f.id)?' from comparison':''}" aria-pressed="${state.compare.includes(f.id)}">${state.compare.includes(f.id)?'Selected':'Compare'}</button>`;}
function renderRecommendations() {
  const pool=recommendationScope==='owned'?pickProfiles():catalogue;
  const context={...recommendationContext(),...(recommendationScope==='owned'?{personal:rotationProfiles(ownedRecords(),journal,{occasion:state.context.occasion,catalogue})}:{})};
  const ranked=rankFragrances(pool,context).slice(0,3);
  const eveningCheckIn=new Date().getHours()>=17&&!checkInDismissed()?checkInCard():'';
  const scenario=activeWeather()?`${weatherLocation.name} · ${Math.round(weatherSnapshot.current.temperature_2m)}°C · ${conditionLabel(weatherSnapshot.current.weather_code)}`:`Manual weather · ${context.weather}`;
  $('#main').innerHTML=`<div class="view-enter">${intro('Let the day lead.','A few thoughtful suggestions, shaped around your setting.','FOR YOUR DAY')}${renderDayWeather()}${eveningCheckIn}<div class="recommend-scope" role="group" aria-label="Recommendation source"><button class="scope-button ${recommendationScope==='owned'?'active':''}" data-rec-scope="owned" aria-pressed="${recommendationScope==='owned'}">${demoWardrobeRecords().length&&!ownedRecords().length?'Demo wardrobe':'My collection'} · ${pickProfiles().length} ready</button><button class="scope-button ${recommendationScope==='catalogue'?'active':''}" data-rec-scope="catalogue" aria-pressed="${recommendationScope==='catalogue'}">Whole catalogue</button></div><section class="context-panel ${activeWeather()?'live-context':''}" aria-label="Recommendation preferences"><div class="context-field weather-setting" ${activeWeather()?'hidden':''}><label for="rec-weather">01 / Weather setting</label><select id="rec-weather" ${activeWeather()?'disabled':''}>${selectOptions(weathers,context.weather,null,weatherLabels)}</select>${activeWeather()?'<span class="hint">From current weather · choose Set manually to override.</span>':''}</div><div class="context-field"><label for="rec-occasion">02 / Choose your plans</label><select id="rec-occasion">${selectOptions(occasions,state.context.occasion)}</select></div><div class="context-field"><label for="rec-note">03 / Follow a note</label><select id="rec-note">${selectOptions(popularNotes,state.context.note,'Surprise me · any note')}</select></div></section><div id="recommend-results"><div class="recommend-head"><h2>${ranked.length===3?'Your day, in three scents.':ranked.length?'Your day, in your collection.':'Your next pick starts here.'}</h2><p>${esc(scenario)} · ${esc(state.context.occasion)}${state.context.note?' · '+esc(state.context.note):''}</p></div><div class="recommend-grid">${ranked.length?ranked.map((r,i)=>recommendCard(r,i)).join(''):'<div class="empty"><h2>Add a bottle to begin.</h2><p>Daily picks use your confirmed fragrances with a wearing profile — or try a generated demo wardrobe first.</p><button class="button" data-go="collection">Open My Collection ↗</button> <button class="button outline" data-demo-try>Try a demo wardrobe</button></div>'}</div></div><div class="how-it-works"><h3>Instinct, with a little logic.</h3><p>Plans come first, then temperature, conditions and your chosen note. Strong trails are deprioritised for heat, work and the gym. Among bottles that suit the day, your ratings, compliments, occasion history and rotation rest break the tie — a bottle worn three times this week rests. Every match explains its fit; alternatives are labelled. ${recommendationScope==='owned'?(demoWardrobeRecords().length?'Demo wardrobe bottles are included so you can see picks working; they are not your bottles and never sync. ':'')+'Only confirmed fragrances in your collection appear here. Body sprays and aftershave stay separate.':'You are exploring the full catalogue, including fragrances outside your collection.'}</p></div><p class="data-note">Occasion, weather and strength are subjective wearing guidance, reviewed against each scent’s character. A fragrance can suit several occasions. Changes to your plans, city and manual settings stay on this browser.</p></div>`;
  wireCheckIn();
  $('#rec-weather').addEventListener('change',e=>{++locationRequest;locationBusy=false;manualWeather=e.target.value;weatherMode='manual';state.context.weather=manualWeather;persistDay();renderRecommendations();$('#rec-weather').focus();});
  [['#rec-occasion','occasion'],['#rec-note','note']].forEach(([selector,key])=>$(selector).addEventListener('change',e=>{state.context[key]=e.target.value;persistDay();renderRecommendations();$(selector).focus();}));
  bindDayWeather();
}
function recommendCard(r,i) {
  const f=r.f;
  const conc=concentrationText(f);
  const owned=ownedRecords().find(record=>record.catalogueId===f.id&&record.productType==='fragrance');
  const wornToday=owned&&journal.entries.some(e=>e.recordId===owned.id&&localDay(e.when)===localDay());
  const wearButton=owned?`<button class="button small log-wear-pick" data-log-wear="${esc(owned.id)}" ${wornToday?'disabled':''}>${wornToday?'Worn today ✓':'Wore this today +'}</button>`:'';
  return `<article class="recommend-card"><div class="art-wrap" style="--tint:${theme(f)[0]}"><button class="card-open" data-open="${f.id}" aria-label="Explore ${esc(f.name)}">${bottle(f,false,true)}</button><span class="rank-tag">0${i+1} / ${['THE FIRST CHOICE','ANOTHER DIRECTION','WORTH EXPLORING'][i]}</span><button class="save-button ${isSaved(f)?'saved':''}" data-save="${f.id}" aria-label="${isSaved(f)?'Unsave':'Save'} ${esc(f.name)}${conc?` ${esc(conc)}`:''}" aria-pressed="${isSaved(f)}">${icon('bookmark')}</button></div><div class="card-copy"><div class="match-heading"><span>${r.label}${estimatedFields(f).some(field=>['weather','occasions','seasons','timeOfDay','sillage','intensity'].includes(field))?'<span class="est-tag" title="Weather, occasion and strength guidance is estimated for this profile">guidance estimated</span>':''}</span><span aria-hidden="true">↗</span></div><p class="card-brand">${esc(f.brand)}</p><button class="card-name" data-open="${f.id}">${esc(f.name)}</button>${concentrationText(f)?`<p class="concentration">${esc(concentrationText(f))}</p>`:''}${subfamilyText(f)?`<p class="card-notes">${esc(subfamilyText(f))}</p>`:''}<div class="match-reasons"><ul>${[...r.reasons,...(r.personalReasons||[])].map(reason=>`<li>${esc(reason)}</li>`).join('')}</ul>${r.caution?`<p class="match-caution">${esc(r.caution)}</p>`:''}</div><div class="card-bottom"><button class="text-button" data-open="${f.id}">Explore notes</button>${isDemoProfile(f.id)&&!isOwned(f.id)?'<span class="demo-tag">Demo wardrobe</span>':''}${compareToggle(f)}</div></div>${wearButton}</article>`;
}
function personalLine(f) {
  const owned=ownedRecords().find(r=>!needsReview(r)&&(r.catalogueId===f.id||(f.aliases||[]).includes(r.catalogueId)));
  const verdict=verdictFor(verdicts,f.id,f.aliases);
  const scentIds=new Set([f.id,...(f.aliases||[])]);
  const wears=journal.entries.filter(e=>(owned&&e.recordId===owned.id)||scentIds.has(e.catalogueId)).length;
  const rating=firstRating(journal.ratings,[owned?.id,f.id,...(f.aliases||[]),owned?.catalogueId]);
  const parts=[owned?'In your collection':isDemoProfile(f.id)?'In demo wardrobe':null,
    wishlistForProfile(wishlist,f.id,f.aliases)?'On your wishlist':null,
    verdict?`Your verdict: ${verdictLabels[verdict.verdict]}`:null,
    rating?`Rated ${rating} / 5`:null,
    wears?`Worn ${wears} ${wears===1?'time':'times'}`:null,
    isSaved(f)?'Saved discovery':null].filter(Boolean);
  return parts.length?parts.join(' · '):'No record yet';
}
function accordMini(f) {
  const bars=accordBars(f).slice(0,3);
  if(!bars.length)return 'Not enough profile';
  return `<ul class="compare-accords">${bars.map(row=>`<li><span>${esc(row.label)}</span><span class="insights-bar" aria-hidden="true"><span class="insights-bar-fill" style="width:${Math.max(4,Math.round(row.share*100))}%"></span></span><span>${accordShareLabel(row.share)}</span></li>`).join('')}</ul>`;
}
function comparePicker(scents) {
  if(scents.length>=3)return '';
  return `<section class="compare-picker" aria-label="Add a scent to compare"><label for="compare-picker">${scents.length?'Add another scent':'Start with a scent'}</label><div class="search-wrap">${icon('search')}<input type="search" id="compare-picker" placeholder="Search name, brand or note…" autocomplete="off" value="${esc(compareQuery)}"></div><div id="compare-picker-results" role="status"></div></section>`;
}
function renderComparePickerResults() {
  const box=$('#compare-picker-results');if(!box)return;
  if(compareQuery.trim().length<2){box.innerHTML='<p class="hint">Type at least two letters. Your own bottles, wishlist and the whole catalogue are all fair game.</p>';return;}
  const results=compareTools.comparePickerResults(catalogue,compareQuery,state.compare);
  box.innerHTML=results.length?`<ul class="compare-picker-list">${results.map(f=>`<li><button data-compare="${f.id}" aria-label="Add ${esc(f.brand)} ${esc(f.name)} to comparison"><span class="card-brand">${esc(f.brand)}</span><span class="compare-picker-name">${esc(f.name)}</span><span class="compare-picker-meta">${esc([concentrationText(f),personalLine(f)].filter(v=>v&&v!=='No record yet').join(' · '))}</span><span aria-hidden="true">+ Add</span></button></li>`).join('')}</ul>`:'<p class="hint">No scent matches that yet. Try a brand or a note instead.</p>';
}
function renderCompare() {
  const {noteOverlap,compareSummary,compareLeaders,rowDiffers}=compareTools;
  const scents=state.compare.map(id=>findProfile(catalogue,id)).filter(Boolean);
  const overlap=noteOverlap(scents),leaders=compareLeaders(scents);
  const leadFor=label=>leaders.find(row=>row.label===label)?.id;
  const strengthCell=(label,value,f)=>`${esc(value||'Not rated')}${leadFor(label)===f.id?' <span class="compare-lead">Leads</span>':''}`;
  const rows=[
    ['Your record',f=>personalLine(f),f=>esc(personalLine(f))],
    ['Scent character',f=>[f.family==='Oriental'?'Amber':f.family,subfamilyText(f)].filter(Boolean).join(' · '),f=>esc([f.family==='Oriental'?'Amber':f.family,subfamilyText(f)].filter(Boolean).join(' · ')||'Not supplied')],
    ['Opening notes',f=>f.topNotes.join(' · '),f=>f.notesAreFlat?'Order not supplied':highlightNotes(f.topNotes,scents,f)||'Not supplied'],
    ['Heart / key notes',f=>f.middleNotes.join(' · '),f=>highlightNotes(f.middleNotes,scents,f)||'Not supplied'],
    ['Base notes',f=>f.baseNotes.join(' · '),f=>f.notesAreFlat?'Order not supplied':highlightNotes(f.baseNotes,scents,f)||'Not supplied'],
    ['Notes only here',f=>overlap.unique[scents.indexOf(f)].join(' · '),f=>esc(overlap.unique[scents.indexOf(f)].join(' · ')||'—')],
    ['Main accords · computed',f=>accordSummary(f),f=>accordMini(f)],
    ['Weather',f=>f.weather.join(' · '),f=>tags(f.weather)],
    ['Occasions',f=>occasionsOf(f).join(' · '),f=>tags(occasionsOf(f))],
    ['Seasons',f=>f.seasons.join(' · '),f=>esc(f.seasons.join(' · ')||'Not rated')],
    ['Time of day',f=>(f.timeOfDay||[]).join(' · '),f=>esc((f.timeOfDay||[]).join(' · ')||'Not rated')],
    ['Vibes',f=>(f.vibes||[]).join(' · '),f=>tags(f.vibes||[])],
    ['Trail / sillage',f=>f.sillage,f=>strengthCell('Biggest trail',f.sillage,f)],
    ['Longevity',f=>f.longevity,f=>strengthCell('Longest-lasting',f.longevity,f)],
    ['Intensity',f=>f.intensity,f=>strengthCell('Most intense',f.intensity,f)],
  ].filter(([,plain])=>!compareDiffOnly||scents.length<2||rowDiffers(scents.map(plain)));
  const summary=compareSummary(scents);
  $('#main').innerHTML=`<div class="view-enter">${intro('The details make the difference.','Bring up to three scents together. Find what sets them apart.','SIDE BY SIDE')}${comparePicker(scents)}${scents.length?`<div class="compare-actions"><button class="button outline small" data-share-compare>Share this comparison ↗</button><button class="button outline small" data-compare-diff aria-pressed="${compareDiffOnly}">${compareDiffOnly?'Show everything':'Only differences'}</button><button class="text-button" data-clear-compare>Clear comparison</button></div>${summary?`<section class="compare-summary" aria-label="How they compare"><p>${esc(summary)}</p>${leaders.length?`<ul class="compare-leaders">${leaders.map(row=>`<li><span>${esc(row.label)}</span><b>${row.name?esc(row.name):'No clear leader'}</b><small>${esc(row.detail)}</small></li>`).join('')}</ul>`:''}</section>`:''}${scents.length===1?'<p class="data-note" style="margin:0 0 22px">One scent selected. Add another above to see their differences.</p>':''}<p class="mobile-compare-hint">Swipe the table sideways to compare every scent.</p><div class="compare-scroll" tabindex="0" role="region" aria-label="Scroll fragrance comparison"><table class="comparison"><caption class="sr-only">Fragrance notes, weather, occasion and performance comparison</caption><thead><tr><th scope="col">THE SCENT</th>${scents.map(f=>`<th scope="col"><div class="compare-art" style="--tint:${theme(f)[0]}">${bottle(f)}</div><p class="card-brand">${esc(f.brand)}</p><h2>${esc(f.name)}</h2>${concentrationText(f)?`<span class="concentration">${esc(concentrationText(f))}</span><br>`:''}<button class="remove" data-compare="${f.id}" aria-label="Remove ${esc(f.name)} from comparison">Remove</button></th>`).join('')}</tr></thead><tbody>${rows.map(([label,,html])=>compareRow(label,scents,html)).join('')}${compareRow('Explore',scents,f=>`<button class="text-button" data-open="${f.id}">View full profile ↗</button>`)}</tbody></table></div><p class="data-note"><span class="shared-note">Lime notes</span> appear in more than one selected fragrance. Leaders and accord bars are computed from the catalogue profiles; strength and longevity are qualitative ratings, not measured hours. Your record row comes only from this device.</p>`:`<div class="empty"><p class="eyebrow">A CLOSER LOOK</p><h2>Some things are better side by side.</h2><p>Search above, or choose “Compare” on two or three fragrances in Explore to see their notes, wearing profiles and your own verdicts together.</p><button class="button" data-go="explore">Find scents to compare <span aria-hidden="true">↗</span></button></div>`}</div>`;
  const picker=$('#compare-picker');
  if(picker){picker.addEventListener('input',e=>{compareQuery=e.target.value;renderComparePickerResults();});renderComparePickerResults();}
}
function compareRow(label,scents,fn) {return `<tr><th scope="row">${label}</th>${scents.map(f=>`<td>${fn(f)}</td>`).join('')}</tr>`;}
function highlightNotes(notes,scents,current) {const elsewhere=new Set(scents.filter(f=>f.id!==current.id).flatMap(f=>notesOf(f).map(noteKey)));return notes.map(n=>elsewhere.has(noteKey(n))?`<span class="shared-note">${esc(n)}</span>`:esc(n)).join(' · ');}
function renderTray() {
  const shown=state.compare.length>0&&state.view!=='compare';
  $('#compare-tray').hidden=!shown;
  document.body.classList.toggle('has-tray',shown);
  $('#nav-count').textContent=state.compare.length;$('#nav-count').hidden=!state.compare.length;
  if(shown) $('#compare-tray').innerHTML=`<span class="tray-label">${state.compare.length} of 3 scents selected</span><span class="tray-names">${state.compare.map(id=>esc(findProfile(catalogue,id)?.name||'')).join(' · ')}</span><button class="button small" data-go="compare">Compare scents <span aria-hidden="true">↗</span></button><button class="icon-button" data-clear-compare aria-label="Clear comparison">×</button>`;
}
function toggleCompare(id) {
  if(state.compare.includes(id)) state.compare=state.compare.filter(x=>x!==id);
  else if(state.compare.length>=3) {toast('Three scents at a time. Remove one to add another.');return;}
  else state.compare.push(id);
  if(state.view==='compare'){compareQuery='';history.replaceState(null,'',compareHashOf(state.compare));renderCompare();$('#compare-picker')?.focus();}
  else {
    document.querySelectorAll('[data-compare]').forEach(button=>{const selected=state.compare.includes(button.dataset.compare),f=findProfile(catalogue,button.dataset.compare);button.setAttribute('aria-pressed',selected);button.textContent=selected?'Selected':'Compare';if(f) button.setAttribute('aria-label',`${selected?'Remove':'Compare'} ${f.name}${selected?' from comparison':''}`);});
  }
  renderTray();
}
function toggleSaved(id) { const previousSaved=[...state.saved];
  const aliases=findProfile(catalogue,id)?.aliases||[];
  const nowSaved=!state.saved.some(x=>x===id||aliases.includes(x));
  state.saved=nowSaved?[...state.saved.filter(x=>x!==id&&!aliases.includes(x)),id]:state.saved.filter(x=>x!==id&&!aliases.includes(x));
  let stored=true;try{localStorage.setItem(storageKeys.saved,JSON.stringify(state.saved));}catch{stored=false;}
  queueAccountSync();
  document.querySelectorAll('[data-save]').forEach(button=>{const f=findProfile(catalogue,button.dataset.save),selected=f?isSaved(f):state.saved.includes(button.dataset.save);button.classList.toggle('saved',selected);button.setAttribute('aria-pressed',selected);if(f) button.setAttribute('aria-label',`${selected?'Unsave':'Save'} ${f.name}`);if(button.classList.contains('detail-save')) button.innerHTML=selected?'Saved to discoveries ✓':'Save for later';});
  if($('#saved-count')){$('#saved-count').textContent=state.saved.length;$('#saved-count').hidden=!state.saved.length;}
  if(state.view==='explore'&&state.category==='saved') renderResults();
  if (!nowSaved) { clearTimeout(toastTimer); const toastEl=$('#toast'); toastEl.innerHTML=(stored?'Removed from saved discoveries.':'Removed for this visit. Browser storage is unavailable.')+' <button type="button" data-undo-saved>Undo</button>'; toastEl.classList.add('show'); toastTimer=setTimeout(()=>toastEl.classList.remove('show'),8000); toastEl.querySelector('[data-undo-saved]').addEventListener('click',()=>{ state.saved=previousSaved; try{localStorage.setItem(storageKeys.saved,JSON.stringify(state.saved));}catch{} queueAccountSync(); document.querySelectorAll('[data-save]').forEach(button=>{ const f=findProfile(catalogue,button.dataset.save),selected=f?isSaved(f):state.saved.includes(button.dataset.save); button.classList.toggle('saved',selected); button.setAttribute('aria-pressed',selected); if(f)button.setAttribute('aria-label',selected?`Unsave ${f.name}`:`Save ${f.name}`); if(button.classList.contains('detail-save'))button.innerHTML=selected?'Saved to discoveries':'Save for later'; }); if($('#saved-count'))$('#saved-count').textContent=state.saved.length; if(state.view==='explore'&&state.category==='saved')renderResults(); toast('Restored to your saved discoveries.'); }); } else toast(stored?'Saved to your discoveries on this browser.':'Saved for this visit. Browser storage is unavailable.');
}
async function shareCompare() {
  const url=`${location.origin}${location.pathname}${compareHashOf(state.compare)}`;
  const names=state.compare.map(id=>findProfile(catalogue,id)).filter(Boolean).map(f=>`${f.brand} ${f.name}`).join(' vs ');
  try {
    if(navigator.share){await navigator.share({title:'Sillage comparison',text:names,url});return;}
    await navigator.clipboard.writeText(url);toast('Comparison link copied.');
  } catch(error) {if(error?.name!=='AbortError')toast('Copy the address bar link to share this comparison.');}
}
async function shareScent(id) {
  const f=findProfile(catalogue,id);if(!f)return;
  const url=`${location.origin}${location.pathname}${scentHash(f.id)}`;
  try {
    if(navigator.share){await navigator.share({title:`${f.brand} ${f.name} · Sillage`,text:`${f.brand} ${f.name} on Sillage`,url});return;}
    await navigator.clipboard.writeText(url);toast('Scent link copied.');
  } catch(error) {if(error?.name!=='AbortError')toast('Copy the address bar link to share this scent.');}
}
let toastTimer;
function toast(message) {clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200);}
function openDetail(id) {
  const f=findProfile(catalogue,id);if(!f)return;
  const conc=concentrationText(f);
  detailOpenId=f.id;
  // An alias link is rewritten in place, never pushed, so Back cannot loop.
  if(location.hash!==scentHash(f.id))history[isScentHash()?'replaceState':'pushState'](null,'',scentHash(f.id));
  if(!f.description)loadCatalogueDetails().then(()=>{if(detailOpenId===id&&$('#detail').open&&findProfile(catalogue,id)?.description)openDetail(id);});
  const similar=similarProfiles(f,catalogue);
  const similarSection=similar.length?`<section class="similar-section"><h3>Similar to this</h3><p class="layering-note">Computed from shared notes, family and seasons — there are no hand-written links, so every scent is judged the same way.</p><div class="similar-grid">${similar.map(s=>`<button class="similar-card" data-open="${s.profile.id}" aria-label="View ${esc(s.profile.brand)} ${esc(s.profile.name)}"><span class="similar-art" style="--tint:${theme(s.profile)[0]}">${bottle(s.profile)}</span><span class="similar-copy"><span class="card-brand">${esc(s.profile.brand)}</span><span class="similar-name">${esc(s.profile.name)}</span>${editionLine(s.profile)?`<span class="concentration">${esc(editionLine(s.profile))}</span>`:''}<span class="similar-reason">${esc(s.reason)}</span></span></button>`).join('')}</div></section>`:'';
  const layering=layeringProfiles(f,catalogue,{limit:12,ownedIds:new Set(pickProfiles().map(p=>p.id))});
  const ownedLayers=layering.filter(l=>l.owned).slice(0,3);
  const catalogueLayers=layering.filter(l=>!l.owned).slice(0,3);
  const layerCard=l=>`<button class="similar-card" data-open="${l.profile.id}" aria-label="View ${esc(l.profile.brand)} ${esc(l.profile.name)}"><span class="similar-art" style="--tint:${theme(l.profile)[0]}">${bottle(l.profile)}</span><span class="similar-copy"><span class="card-brand">${esc(l.profile.brand)}</span><span class="similar-name">${esc(l.profile.name)}</span>${editionLine(l.profile)?`<span class="concentration">${esc(editionLine(l.profile))}</span>`:''}<span class="similar-reason">${esc(l.reason)}</span><span class="similar-reason" data-layer-plan="${l.profile.id}"></span>${l.owned?`<span class="owned-tag">${isDemoProfile(l.profile.id)&&!isOwned(l.profile.id)?'In demo wardrobe':'In your collection'}</span>`:''}</span></button>`;
  const layeringSection=layering.length?`<section class="similar-section"><h3>Layers well with</h3><p class="layering-note">A good layer shares a dry-down note that holds the two together, while the second scent adds something fresh up top. Where a pair only links in the heart, the card says so. Each card names the spray order for that pair.</p>${ownedLayers.length?`<h4 class="layering-subhead">From your collection</h4><div class="similar-grid">${ownedLayers.map(layerCard).join('')}</div>`:''}${catalogueLayers.length?`<h4 class="layering-subhead">${ownedLayers.length?'Also from the catalogue':'From the catalogue'}</h4><div class="similar-grid">${catalogueLayers.map(layerCard).join('')}</div>`:''}</section>`:'';
  const accords=accordBars(f);
  const accordSection=accords.length?`<section class="accord-section" aria-label="Computed accord profile"><h3>Accord profile · computed</h3><ul class="insights-bars accord-bars">${accords.map((row,i)=>`<li data-accord="${row.accord}"><span class="insights-bar-label" data-accord="${row.accord}">${accordMotifSvg(row.accord)}${esc(row.label)}</span><span class="insights-bar" aria-hidden="true"><span class="${i===0?'insights-bar-fill top':'insights-bar-fill'}" style="width:${Math.max(4,Math.round(row.share*100))}%"></span></span><span class="insights-bar-count">${accordShareLabel(row.share)}${row.notes.length?` · ${esc(row.notes.slice(0,3).join(', '))}`:''}</span></li>`).join('')}</ul><p class="layering-note">Worked out from the listed notes (dry-down notes weigh most), family and vibes — a summary of the profile above, not an official accord breakdown.</p></section>`:'';
  const verdictEntry=verdictFor(verdicts,f.id,f.aliases);
  const verdictSection=`<section class="verdict-section" aria-label="Your verdict"><h3>Your verdict</h3><p class="layering-note">${verdictEntry?`You called this “${esc(verdictLabels[verdictEntry.verdict])}”${verdictEntry.updatedAt?` on ${esc(new Date(verdictEntry.updatedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}))}`:''}. Change it any time — it is your record, not a public rating.`:'Tried it, sampled it, or saving it for a first spray? Leave your own call so future-you knows.'}</p><div class="verdict-options" role="group" aria-label="Verdict for ${esc(f.name)}">${verdictOptions.map(([value,label])=>`<button class="chip verdict-chip ${verdictEntry?.verdict===value?'selected':''}" data-verdict-for="${esc(f.id)}" data-verdict-value="${value}" aria-pressed="${verdictEntry?.verdict===value}">${label}</button>`).join('')}${verdictEntry?`<button class="text-button" data-verdict-for="${esc(f.id)}" data-verdict-value="">Clear verdict</button>`:''}</div>${verdictEntry?`<div class="verdict-share"><button type="button" class="button outline small" data-share-verdict="${esc(f.id)}">Share my verdict ↗</button><span class="hint">A card with your call and the notes — your private note stays off it.</span></div>`:''}${verdictEntry?`<form class="verdict-note-form" data-verdict-note="${esc(f.id)}"><label>Verdict note<input name="note" maxlength="500" placeholder="e.g. Too sweet on skin; great first hour" value="${esc(verdictEntry.note||'')}"></label><button class="button outline small">Save note</button></form>`:''}</section>`;
  const owned=ownedRecords().find(r=>!needsReview(r)&&(r.catalogueId===id||(f.aliases||[]).includes(r.catalogueId)));
  const demo=isDemoProfile(id)&&!owned;
  const collectionNote=demo?`<section class="owned-source-note"><h3>${demoWardrobeLabel}</h3><p>This bottle is part of the generated demo shelf. It is not in your collection or journal, and it never syncs or appears in backups. Add it above if you own it for real.</p><button class="text-button" data-demo-clear style="margin-top:12px">Clear the demo wardrobe ↗</button></section>`:owned?`<section class="owned-source-note"><h3>Your collection entry</h3><p>${owned.sourceRows?.length?'From item'+(owned.sourceRows.length>1?'s':'')+' '+owned.sourceRows.join(', ')+' in your supplied list.':esc(owned.sourceLabel||'Added by you on this browser.')}${owned.note?'<br>'+esc(owned.note):''}</p><button class="text-button" data-edit-owned="${esc(owned.id)}" style="margin-top:12px">Edit your bottle ↗</button>${journalControls(owned)}</section>`:'';
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>THE SCENT PROFILE · ${isOwned(f.id)?'IN YOUR COLLECTION':demo?'DEMO WARDROBE':'DISCOVERY CATALOGUE'}</span><button class="close-dialog" aria-label="Close fragrance details" data-close>×</button></div><div class="detail-top"><div class="detail-art-wrap"><div class="detail-art" style="--tint:${theme(f)[0]}">${bottle(f,true,true)}</div><p class="photo-credit">${photoCredit(f)}</p></div><div class="detail-summary"><p class="card-brand">${esc(f.brand)}${f.year?' · '+f.year:''}</p><h2 id="dialog-title">${esc(f.name)}</h2>${editionLine(f)?`<div class="concentration">${esc(editionLine(f))}</div>`:''}${f.family||f.vibes?.length?`<div class="detail-meta">${f.family?`<span class="detail-family">${esc(f.family==='Oriental'?'Amber':f.family)}</span>`:''}${(f.vibes||[]).filter(v=>v.toLowerCase()!==String(f.family||'').toLowerCase()).slice(0,4).map(v=>`<span>${esc(v)}</span>`).join('')}</div>`:''}<p>${f.description?esc(f.description):'Opening the full profile…'}${f.description?estTag(f,'description'):''}</p><div class="detail-actions"><button class="button small" data-add-owned="${f.id}">${isOwned(f.id)?'In My Collection ✓':'Add to My Collection'}</button><button class="button outline small" data-add-wishlist="${f.id}">${wishlistForProfile(wishlist,f.id,f.aliases)?'On your wishlist ✓':'Add to Wishlist'}</button><button class="button outline small detail-save" data-save="${f.id}" aria-label="${isSaved(f)?'Unsave':'Save'} ${esc(f.name)}${conc?` ${esc(conc)}`:''}" aria-pressed="${isSaved(f)}">${isSaved(f)?'Saved to discoveries ✓':'Save for later'}</button>${compareToggle(f)}<button class="button outline small" data-share-scent="${f.id}">Copy scent link ↗</button>${photosLoaded&&!photos[f.id]?.path?'<button class="button outline small" data-ugc-prompt>Own this? Offer your photo ↓</button>':''}</div></div></div><div class="detail-body">${collectionNote}<h3>${f.notesUnavailable?'Note profile':f.notesAreFlat?'Key notes · order not specified':'The note journey'}</h3>${noteJourney(f)}<div class="wear-grid"><div><h3>When it feels right${estTag(f,'weather')}</h3>${tags(f.weather)}</div><div><h3>Where it fits${estTag(f,'occasions')}</h3>${tags(occasionsOf(f))}</div></div>${f.wearingRationale?`<p class="wearing-rationale">${esc(f.wearingRationale)}</p>`:''}<div class="performance"><span>The trail${estTag(f,'sillage')}<b>${esc(f.sillage)}</b></span><span>Longevity${estTag(f,'longevity')}<b>${esc(f.longevity)}</b></span><span>Intensity${estTag(f,'intensity')}<b>${esc(f.intensity||'Not rated')}</b></span><span>Season${estTag(f,'seasons')}<b>${esc(f.seasons.length?f.seasons.join(' / '):'Not rated')}</b></span></div><div id="personal-slot"></div>${accordSection}${verdictSection}<div id="votes-slot"></div><div id="ugc-photo-slot"></div>${owned||demo?'':`<div id="blind-buy-slot"></div>`}${similarSection}${layeringSection}<p class="detail-source">Source: <a href="${esc(f.sourceUrl||'https://github.com/t3hj/Sillage/blob/main/catalogue/data/core.json')}" target="_blank" rel="noopener noreferrer">${esc(f.profileOrigin||'Sillage repository catalogue')} ↗</a>. Wearing guidance is subjective${estimatedNote(f)}. Notes describe a fragrance profile, not an ingredient or allergen list.</p></div>`;
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
  import('./detail-extras.mjs').then(m=>{
    if(detailOpenId!==f.id||!$('#detail').open)return;
    document.querySelectorAll('[data-layer-plan]').forEach(slot=>{const partner=findProfile(catalogue,slot.dataset.layerPlan);const plan=partner&&m.layeringPlan(f,partner);if(plan)slot.textContent=`${plan.text} ${plan.caution}`;});
    const slot=$('#personal-slot');
    if(slot)slot.innerHTML=m.personalWearLine(m.personalWearSummary(journal,{catalogueId:f.id,aliases:f.aliases,recordId:owned?.id||''}));
  }).catch(()=>{});
  if(!owned&&!demo)blindBuyProfile(f);
  votesProfile(f);
  ugcProfile(f);
  $('.verdict-note-form')?.addEventListener('submit',event=>{event.preventDefault();const entry=verdictFor(verdicts,f.id,f.aliases);if(!entry)return;try{verdicts=setVerdict(verdicts,f.id,entry.verdict,{note:String(new FormData(event.target).get('note')||'')});}catch(error){toast(error.message);return;}toast(persistVerdicts()?'Verdict note saved.':'Saved for this visit. Browser storage is unavailable.');openDetail(f.id);});
}
function about() {
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>A NOTE ON SILLAGE</span><button class="close-dialog" data-close aria-label="Close about">×</button></div><div class="about"><p class="eyebrow">DISCOVERY, WITH INTENTION</p><h2 id="dialog-title">Your space for a little scent exploration.</h2><p>This explorer brings your Sillage collection-app concept to life, combining <a href="https://github.com/t3hj/Sillage" target="_blank" rel="noopener noreferrer">the Sillage repository catalogue</a> with additional sourced profiles. The collection starts empty; add the bottles you own. My Collection tracks ownership separately from bookmarks. Edits and additions save on the current browser and sync to your account when connected. Conflicting changes are reviewed before either copy is replaced.</p><ul><li><b>Browse by instinct.</b> Search names, brands and notes, or combine weather and occasion filters. Note chips match any or all selected notes, advanced filters cover brand, family, season, strength, shelf and verdict, and closest note matches appear when few scents carry your notes together.</li><li><b>Leave a verdict.</b> Love it, like it, meh, not for me or want to try — your call on any scent, owned or sampled, kept with your ratings in backups and sync. Accord bars on each profile are computed from its notes, family and vibes.</li><li><b>Compare the details.</b> Select up to three scents to see note overlap, computed leaders, wearing profiles and your own verdicts side by side — then share the comparison as a link. Any scent profile has its own link too — copy it from the profile to send someone straight to that scent.</li><li><b>Set the scene.</b> Recommendations use current city weather or your manual scenario, your plans and an optional note. Choose or change your city in For your day. Matches explain their fit, with strong trails deprioritised for heat and shared spaces.</li><li><b>Keep a discovery.</b> Bookmarks are a separate discovery shortlist and sync with your account when connected. Use My Collection to manage owned fragrances.</li></ul><p>Bottle photographs show real products, matched to the fragrance and concentration. Image credits are linked in each scent profile. A photo is left unavailable when the exact variant cannot be verified; those entries show the brand's initial instead. Bottle size and packaging may vary. Some additional profiles are sourced from the repository’s Scento dataset (© Scento, CC BY 4.0). Their weather, occasion and strength tags are estimates. <a href="data-notice.html" target="_blank" rel="noopener noreferrer">Data credits ↗</a> · <a href="privacy.html" target="_blank" rel="noopener noreferrer">Privacy ↗</a>. Qualitative wearing tags may not suit every wearer. Signing in is optional: it only turns on sync across your devices, and your collection stays on this device unless you sign in.</p></div>`;
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
}
function dataBackup() {
  loadSyncTools();
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>YOUR DATA, WITH YOU</span><button class="close-dialog" data-close aria-label="Close backup settings">×</button></div><div class="owned-form-wrap backup-panel"><p class="eyebrow">DATA &amp; BACKUP</p><h2 id="dialog-title">Keep your scent wardrobe.</h2><p>Your collection, notes, bookmarks, wishlist, verdicts, ratings and wear history save on this device and sync to your signed-in account when connected. Weather preferences and location are never synced; a chosen town travels only in a backup you download, and device coordinates never do. Keep a backup before clearing site data or replacing a copy during conflict resolution.</p><div id="sync-panel">${syncPanel()}</div><div id="offline-panel">${offlinePanel()}</div><section><h3>Demo wardrobe</h3><p>${demoWardrobeRecords().length?`${demoWardrobeLabel}: ${demoWardrobeRecords().length} generated bottles are on this device for exploring picks and layering. They are never synced and never included in backups.`:'A generated shelf of twelve catalogue bottles for exploring daily picks and layering. Clearly labelled, kept only on this device, never synced or exported.'}</p><div class="sync-actions">${demoWardrobeRecords().length?'<button class="button outline small" data-demo-replace>Replace with my bottles</button><button class="button outline small" data-demo-clear>Clear demo</button>':'<button class="button outline small" data-demo-try>Try a demo wardrobe</button>'}</div></section><section><h3>Take a copy</h3><p>The JSON file includes your additions, edits, removals, saved discoveries, wishlist, verdicts, ratings, wear history and preferences. All your collection entries are included in this backup. Demo wardrobe bottles never are.</p><button class="button small" id="export-backup">Download backup ↓</button><p class="hint" id="backup-export-status" role="status"></p><h4 class="export-lists-title">Shareable lists</h4><p>A readable list of your shelf, wishlist and verdicts to paste into a post or note, or a CSV for a spreadsheet. Private notes, prices and record ids stay out; demo bottles never appear.</p><div class="sync-actions"><button class="button outline small" data-export-list="markdown">Download list (Markdown) ↓</button><button class="button outline small" data-export-list="csv">Download list (CSV) ↓</button></div></section><section><h3>Bring a backup back</h3><p>Choose a backup exported by this explorer. You can review its contents before replacing this browser’s saved changes. Restored changes can be synced after you review any differences from your account copy.</p><label class="form-field">Sillage backup file<input id="backup-file" type="file" accept="application/json,.json"></label><details><summary>Or paste backup JSON</summary><label class="form-field">Backup JSON<textarea id="backup-text" maxlength="2000000" rows="5" spellcheck="false" placeholder="Paste an exported Sillage explorer backup"></textarea></label><button class="button outline small" id="review-pasted-backup">Review backup</button></details><div id="backup-review" role="status" aria-live="polite"></div></section></div>`;
  let draft=null;
  const review=text=>{
    try {draft=parseBackup(text);const summary=backupSummary(draft,collectionSeed,catalogue);$('#backup-review').innerHTML=`<div class="backup-review"><h3>Ready to restore</h3><p>${summary.records} collection entries · ${summary.fragrances} fragrances · ${summary.saved} saved discoveries${summary.wishlist?` · ${summary.wishlist} wishlist entries`:''}${summary.verdicts?` · ${summary.verdicts} verdicts`:''}.</p><p>This replaces this browser’s collection changes, saved discoveries, ratings, wear history and day preferences${summary.wishlist?' and wishlist':''}. Download your current backup first if you want to keep it.</p><button class="button small" id="restore-backup">Replace browser data &amp; restore</button><button class="text-button" id="cancel-backup">Cancel</button></div>`;
      $('#restore-backup').addEventListener('click',()=>{
        try {restoreBackup(localStorage,draft);localStorage.removeItem('sillage-sync-meta-v1');$('#backup-review').innerHTML='<p>Backup restored. Reopening your collection…</p>';location.hash='collection';location.reload();}
        catch(error){$('#backup-review').textContent=error.message;}
      });
      $('#cancel-backup').addEventListener('click',()=>{draft=null;$('#backup-review').textContent='Restore cancelled. Your data has not changed.';});
    } catch(error){draft=null;$('#backup-review').textContent=error.message;}
  };
  $('#export-backup').addEventListener('click',()=>{
    const data=makeBackup(collectionChanges,state.saved,{...state.context,weatherMode,locationMode,location:weatherLocation,weather:manualWeather},new Date(),journal,wishlist,verdicts);
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download=`Sillage-backup-${new Date().toISOString().slice(0,10)}.json`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    const summary=backupSummary(data,collectionSeed,catalogue);$('#backup-export-status').textContent=`Backup download started: ${summary.records} collection entries, ${summary.saved} saved discoveries${summary.wishlist?`, ${summary.wishlist} wishlist entries`:''}${summary.verdicts?`, ${summary.verdicts} verdicts`:''}, with an integrity checksum. Keep the file somewhere you can find it on your next device.`;
  });
  $('#backup-file').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    if(file.size>2_000_000){$('#backup-review').textContent='Choose a Sillage explorer backup smaller than 2 MB.';return;}
    try{review(await file.text());}catch{$('#backup-review').textContent='The file could not be read. Try again or paste its JSON.';}
  });
  $('#review-pasted-backup').addEventListener('click',()=>review($('#backup-text').value));
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
}
let journalQuery='',journalOccasion='',journalDate='',journalUndo=null;
function storeJournal(next) {
  try{localStorage.setItem(storageKeys.journal,JSON.stringify(next));journal=next;queueAccountSync();return true;}
  catch{toast('Browser storage could not save this change. Your journal has not changed.');return false;}
}
function journalControls(record) {
  if(record.productType!=='fragrance'||isDemoRecord(record))return '';
  const rating=journal.ratings[record.id]||0,todayWear=journal.entries.find(e=>e.recordId===record.id&&localDay(e.when)===localDay()),worn=!!todayWear;
  return `<div class="journal-controls"><button class="button small" data-log-wear="${esc(record.id)}" ${worn?'disabled':''}>${worn?'Worn today ✓':'Wore today +'}</button>${worn?`<button class="text-button" data-share-sotd="${esc(todayWear.id)}">Share scent of the day ↗</button>`:''}<label>Your rating<select data-rating="${esc(record.id)}" aria-label="Your rating for ${esc(record.name)}"><option value="0">Not rated</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${rating===n?'selected':''}>${n} / 5 ${'★'.repeat(n)}</option>`).join('')}</select></label><button class="text-button" data-go="journal">Open journal ↗</button></div>`;
}
function wearToday(id) {
  const record=ownedRecords().find(r=>r.id===id);if(!record)return;
  try{const result=logWear(journal,record,recommendationContext());if(!result.added){toast('This bottle is already logged for today.');return;}
    if(storeJournal(result.journal)){toast(`${record.name} logged for today.`);if($('#detail').open){$('#detail').close();}render();}
  }catch(error){toast(error.message);}
}
const checkInDismissed=()=>{try{return localStorage.getItem('sillage-checkin-dismissed-v1')===localDay();}catch{return false;}};
function checkInCard() {
  const offer=checkInFor(journal);
  if(!offer)return '';
  const e=offer.entry;
  const field=(name,label,inner)=>offer.missing.includes(name)?`<label class="checkin-field">${label}${inner}</label>`:'';
  return `<section class="checkin" aria-labelledby="checkin-title"><div><p class="eyebrow">EVENING CHECK-IN</p><h2 id="checkin-title">How did ${esc(e.name)} wear?</h2><p>Optional, ten seconds — it feeds your wear insights. Skip anything you did not notice.</p></div><form id="checkin-form" data-entry="${esc(e.id)}">${field('compliments','Compliments',`<input name="compliments" type="number" min="0" max="999" step="1" inputmode="numeric" placeholder="0">`)}${field('sprays','Sprays',`<input name="sprays" type="number" min="0" max="999" step="1" inputmode="numeric" placeholder="—">`)}${field('longevityHours','Still noticeable after',`<select name="longevityHours"><option value="">Not sure</option>${[2,4,6,8,10,12].map(h=>`<option value="${h}">${h} hours</option>`).join('')}</select>`)}<div class="checkin-actions"><button class="button small">Save check-in</button><button type="button" class="text-button" data-dismiss-checkin>Not tonight</button></div><p id="checkin-error" role="status"></p></form></section>`;
}
function wireCheckIn() {
  const form=$('#checkin-form');if(!form)return;
  form.addEventListener('submit',event=>{event.preventDefault();
    const data=new FormData(form),details={};
    for(const name of ['compliments','sprays'])if(data.has(name)){const v=String(data.get(name)).trim();if(v)details[name]=Number(v);}
    if(data.has('longevityHours')&&String(data.get('longevityHours')))details.longevityHours=Number(data.get('longevityHours'));
    try{const next=updateWearDetails(journal,form.dataset.entry,details);
      if(storeJournal(next)){toast('Check-in saved.');render();}
    }catch(error){$('#checkin-error').textContent=error.message;}
  });
}
let thisOrThatState=normaliseThisOrThat(null);try{thisOrThatState=normaliseThisOrThat(JSON.parse(localStorage.getItem(thisOrThatKey)||'null'));}catch{}
let thisOrThatRound=0;
function persistThisOrThat(){try{localStorage.setItem(thisOrThatKey,JSON.stringify(thisOrThatState));}catch{}}
let insightsPeriod='30';
try{const saved=localStorage.getItem('sillage-insights-period-v1');if(['30','90','all'].includes(saved))insightsPeriod=saved;}catch{}
function insightsBars(rows,total){
  const max=Math.max(...rows.map(r=>r.count),1);
  return `<ul class="insights-bars">${rows.map((r,i)=>`<li><span class="insights-bar-label">${esc(r.label)}</span><span class="insights-bar" aria-hidden="true"><span class="${i===0?'insights-bar-fill top':'insights-bar-fill'}" style="width:${Math.round(r.count/max*100)}%"></span></span><span class="insights-bar-count">${r.count} ${r.count===1?'wear':'wears'}${total?` · ${Math.round(r.count/total*100)}%`:''}</span></li>`).join('')}</ul>`;
}
let insightsTools=null;
const loadInsights=()=>insightsTools?Promise.resolve(insightsTools):import('./insights.mjs').then(m=>(insightsTools=m));
function paintInsights(records){
  loadInsights().then(m=>{const host=$('#insights-slot');if(!host||state.view!=='journal')return;
    host.innerHTML=renderInsights(records,m.wearInsights);}).catch(()=>{});
}
function renderInsights(records,wearInsights){
  const windowDays=insightsPeriod==='all'?null:Number(insightsPeriod);
  const ins=wearInsights(journal,records,{windowDays,catalogue});
  const periodControl=`<div class="insights-period" role="group" aria-label="Insights period">${[['30','30 days'],['90','90 days'],['all','All time']].map(([value,label])=>`<button type="button" data-insights-period="${value}" aria-pressed="${insightsPeriod===value}" class="${insightsPeriod===value?'active':''}">${label}</button>`).join('')}</div>`;
  const head=`<section class="insights" aria-labelledby="insights-title"><div class="insights-head"><div><p class="eyebrow">INSIGHTS</p><h2 id="insights-title">What you actually wear.</h2></div><div class="collection-actions">${ins.totalWears?periodControl:''}${ins.totalWears?'<button type="button" class="button outline small" data-share-wrapped>Wrapped card ↗</button>':''}</div></div>`;
  const foot=`<p class="data-note">Insights are worked out on this device from your journal. Nothing is uploaded.${authSession?' Your journal syncs to your account; insights still run locally.':''}</p></section>`;
  if(!ins.totalWears)
    return `${head}<div class="empty"><h2>Insights grow from your journal.</h2><p>Log a few wears and Sillage will show your most-worn scents, neglected gems and when you reach for them.</p><button class="button outline small" data-go="collection">Log today's wear ↗</button></div>${foot}`;
  if(!ins.wearsInWindow)
    return `${head}<div class="empty"><h2>No wears in the last ${windowDays} days.</h2><p>Your last wear was ${esc(new Date(ins.lastWearAt).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}))}.</p><button class="button outline small" data-insights-period="all">See all time</button></div>${foot}`;
  const summary=`<div class="journal-stats insights-summary"><span><b>${ins.wearsInWindow}</b> ${ins.wearsInWindow===1?'wear':'wears'} logged</span><span><b>${ins.daysWithScent}</b> ${ins.daysWithScent===1?'day':'days'} with a scent</span><span><b>${ins.distinctScents}</b> ${ins.distinctScents===1?'bottle':'bottles'} worn</span>${ins.currentStreakDays>1?`<span><b>${ins.currentStreakDays}</b> day streak</span>`:''}</div>`;
  const mostWorn=`<div class="insights-card"><h3>Most worn</h3>${insightsBars(ins.mostWorn.map(m=>({label:`${m.name}${m.brand?' · '+m.brand:''}`,count:m.count})),ins.wearsInWindow)}</div>`;
  const gems=ins.neglectedFavourites.length?`<div class="insights-card"><h3>Neglected gems</h3><p class="insights-sub">Owned, rated 4–5 stars, but not getting picked.</p><ul class="insights-gems">${ins.neglectedFavourites.map(g=>`<li><span><b>${esc(g.name)}</b>${g.brand?` <span class="insights-muted">${esc(g.brand)}</span>`:''}<br><span class="insights-muted">${g.daysSince===null?'Never worn yet':`Not worn in ${g.daysSince} ${g.daysSince===1?'day':'days'}`} · ${g.rating}★</span></span><button class="button outline small" data-log-wear="${esc(g.recordId)}">Wear today</button></li>`).join('')}</ul></div>`:'';
  const nudge=ins.totalWears<3?`<p class="data-note">Log ${3-ins.totalWears} more ${3-ins.totalWears===1?'wear':'wears'} to unlock occasion and weather insights.</p>`:'';
  const rotation=wardrobeRotation(records,journal,{profiles:ownedProfiles()});
  const rotationRows=[
    ...rotation.dueNext.slice(0,3).map(r=>`<li><span><b>${esc(r.name)}</b>${r.brand?` <span class="insights-muted">${esc(r.brand)}</span>`:''}<br><span class="insights-muted">Due a turn · ${esc(r.reason)}</span></span><button class="button outline small" data-log-wear="${esc(r.recordId)}">Wear today</button></li>`),
    ...rotation.complimentLeaders.map(r=>`<li><span><b>${esc(r.name)}</b>${r.brand?` <span class="insights-muted">${esc(r.brand)}</span>`:''}<br><span class="insights-muted">Compliment leader · ${r.compliments} across ${r.wearsWithComplimentData} recorded wears</span></span></li>`),
    ...rotation.overplayed.map(r=>`<li><span><b>${esc(r.name)}</b>${r.brand?` <span class="insights-muted">${esc(r.brand)}</span>`:''}<br><span class="insights-muted">Resting it helps · ${esc(r.reason.toLowerCase())}</span></span></li>`),
  ];
  const coverageLine=rotation.coverage&&(rotation.coverage.uncoveredOccasions.length||rotation.coverage.thinSeasons.length)
    ?`<p class="insights-sub">Shelf gaps${rotation.coverage.unlinked?' among linked scents':''}: ${[...rotation.coverage.uncoveredOccasions.map(o=>`nothing for ${o.toLowerCase()}`),...rotation.coverage.thinSeasons.map(x=>`thin for ${x.toLowerCase()}`)].join(' · ')}.</p>`:'';
  const rotationCard=rotationRows.length||coverageLine?`<div class="insights-card rotation-card"><h3>Wardrobe rotation</h3><p class="insights-sub">${rotation.wornLast30} of ${rotation.bottles} bottles worn in the last 30 days. Daily picks now weigh compliments, occasion history and rest, after weather and plans fit.</p>${coverageLine}${rotationRows.length?`<ul class="insights-gems">${rotationRows.join('')}</ul>`:''}</div>`:'';
  const occasion=ins.totalWears>=3&&ins.byOccasion.length?`<div class="insights-card"><h3>When you wear</h3>${insightsBars(ins.byOccasion,ins.wearsInWindow)}</div>`:'';
  const weather=ins.totalWears>=3&&ins.byWeather.length?`<div class="insights-card"><h3>Weather you reach for</h3>${insightsBars(ins.byWeather,ins.wearsInWindow)}</div>`:'';
  const extras=[];
  if(ins.compliments)extras.push(`${ins.compliments.total} ${ins.compliments.total===1?'compliment':'compliments'} recorded (${ins.compliments.perWear.toFixed(1)} per wear with data)`);
  if(ins.sprays)extras.push(`${ins.sprays.perWear.toFixed(1)} sprays on average`);
  if(ins.longevity)extras.push(`lasts ${ins.longevity.perWear.toFixed(1)}h on average where recorded`);
  if(ins.neverWorn.count)extras.push(`${ins.neverWorn.count} owned ${ins.neverWorn.count===1?'bottle':'bottles'} never worn yet${ins.neverWorn.names.length?`: ${ins.neverWorn.names.join(', ')}`:''}`);
  const extraLine=extras.length?`<p class="data-note">${esc(extras.join(' · '))}</p>`:'';
  return `${head}${summary}<div class="insights-grid">${mostWorn}${rotationCard}${gems}${occasion}${weather}</div>${nudge}${extraLine}${foot}`;
}
function tasteBars(rows){
  const max=Math.max(...rows.map(r=>r.share),0.01);
  return `<ul class="insights-bars">${rows.map((r,i)=>`<li><span class="insights-bar-label">${esc(r.label)}</span><span class="insights-bar" aria-hidden="true"><span class="${i===0?'insights-bar-fill top':'insights-bar-fill'}" style="width:${Math.round(r.share/max*100)}%"></span></span><span class="insights-bar-count">${Math.round(r.share*100)}% · ${r.count} ${r.count===1?'scent':'scents'}</span></li>`).join('')}</ul>`;
}
function renderTasteProfile(){
  const taste=tasteProfile({catalogue,collection:ownedRecords(),journal,wishlist});
  const head=`<section class="insights taste" aria-labelledby="taste-title"><div class="insights-head"><div><p class="eyebrow">TASTE PROFILE</p><h2 id="taste-title">What your shelf says.</h2></div>${taste.hasData?'<button type="button" class="button outline small" data-share-card>Share card ↗</button>':''}</div>`;
  const foot=`<p class="data-note">Worked out on this device from your collection, ratings, wears and wishlist — owned bottles count most, then top-priority wishlist scents and what you actually wear. Nothing extra is stored, and the profile itself never syncs or joins a backup. A share card is drawn on this device from the same figures — no account details, dates or journal notes — and only leaves it if you share or save the image.${demoWardrobeRecords().length?' Your demo wardrobe is not counted: it is not your taste.':''}</p></section>`;
  if(!taste.hasData)
    return `${head}<div class="empty"><h2>Your taste profile grows from your shelf.</h2><p>Add a bottle, log a wear or save a scent to your wishlist and Sillage will show the notes, families and seasons you reach for — and the gaps worth exploring.</p><div class="empty-actions"><button class="button small" data-go="collection">Add a bottle ↗</button><button class="button outline small" data-go="explore">Explore notes ↗</button></div></div>${foot}`;
  const basis=[taste.counts.owned?`${taste.counts.owned} owned ${taste.counts.owned===1?'bottle':'bottles'}`:'',taste.counts.wears?`${taste.counts.wears} logged ${taste.counts.wears===1?'wear':'wears'}`:'',taste.counts.wishlist?`${taste.counts.wishlist} wishlist ${taste.counts.wishlist===1?'scent':'scents'}`:''].filter(Boolean).join(' · ');
  const notes=`<div class="insights-card"><h3>Notes you reach for</h3><div class="note-explorer-chips">${taste.topNotes.map(n=>`<button class="chip" data-note-open="${esc(n.note)}" aria-label="Explore scents with ${esc(n.note)}" ${chipMotif(n.note)}${esc(n.note)} <span class="note-count">${Math.round(n.share*100)}%</span></button>`).join('')}</div><p class="insights-sub taste-note-hint">Tap a note to explore scents built around it.</p></div>`;
  const families=taste.topFamilies.length?`<div class="insights-card"><h3>Families</h3>${tasteBars(taste.topFamilies.map(f=>({...f,label:f.label==='Oriental'?'Amber':f.label})))}</div>`:'';
  const seasons=taste.topSeasons.length?`<div class="insights-card"><h3>Seasons</h3>${tasteBars(taste.topSeasons)}</div>`:'';
  const gaps=taste.gaps.length?`<div class="insights-card"><h3>Gaps worth exploring</h3><ul class="taste-gaps">${taste.gaps.map(g=>`<li><b>${esc(g.label==='Oriental'?'Amber':g.label)}</b><span>${esc(g.detail)}.</span></li>`).join('')}</ul><button class="button outline small" data-go="explore">Explore the catalogue ↗</button></div>`:'';
  const unlinked=taste.counts.unlinked?`<p class="data-note">${taste.counts.unlinked} ${taste.counts.unlinked===1?'bottle is':'bottles are'} not linked to a catalogue profile yet, so ${taste.counts.unlinked===1?'it cannot':'they cannot'} shape this profile.</p>`:'';
  return `${head}<p class="taste-basis" role="status">From ${esc(basis)}${taste.counts.rated?` · ${taste.counts.rated} rated`:''}.</p><div class="insights-grid">${notes}${families}${seasons}${gaps}</div>${unlinked}${foot}`;
}
function renderShelfBalance(records){
  const balance=shelfBalance(records,journal,{profiles:ownedProfiles()});
  if(!balance.hasData)return '';
  const nameOf=r=>`<b>${esc(r.name)}</b>${r.brand?` <span class="insights-muted">${esc(r.brand)}</span>`:''}`;
  const workhorses=balance.workhorses.length?`<div class="insights-card"><h3>Workhorses</h3><p class="insights-sub">Widest listed spread of occasions and seasons.</p><ul class="insights-gems">${balance.workhorses.map(r=>`<li><span>${nameOf(r)}<br><span class="insights-muted">${esc(r.reason)}</span></span></li>`).join('')}</ul></div>`:'';
  const sole=balance.soleCover.length?`<div class="insights-card"><h3>Only cover</h3><p class="insights-sub">Your shelf's only answer here.</p><ul class="insights-gems">${balance.soleCover.map(r=>`<li><span><b>${esc(r.label)}</b><br><span class="insights-muted">Only ${esc(r.name)}${r.brand?` by ${esc(r.brand)}`:''} is listed for ${esc(r.label.toLowerCase())}.</span></span></li>`).join('')}</ul></div>`:'';
  const neighbours=balance.closeNeighbours.length?`<div class="insights-card"><h3>Close neighbours</h3><p class="insights-sub">A deep overlap of listed notes.</p><ul class="insights-gems">${balance.closeNeighbours.map(pair=>`<li><span>${nameOf(pair.a)} <span class="insights-muted">×</span> ${nameOf(pair.b)}<br><span class="insights-muted">Share ${pair.sharedCount} listed ${pair.sharedCount===1?'note':'notes'} (${esc(pair.sharedNotes.join(', '))})${pair.family?` · both ${esc(pair.family==='Oriental'?'Amber':pair.family)}`:''} · ${Math.round(pair.overlap*100)}% of their listed notes overlap</span></span></li>`).join('')}</ul></div>`:'';
  const family=balance.topFamily?`<p class="insights-sub balance-family">${balance.topFamily.count} of ${balance.linkedBottles} linked bottles (${Math.round(balance.topFamily.share*100)}%) are ${esc(balance.topFamily.label==='Oriental'?'Amber':balance.topFamily.label)} — your shelf leans that way.</p>`:'';
  if(!workhorses&&!sole&&!neighbours&&!family)return '';
  return `<section class="insights shelf-balance" aria-labelledby="shelf-balance-title"><div class="insights-head"><div><p class="eyebrow">SHELF BALANCE · FROM YOUR SHELF</p><h2 id="shelf-balance-title">Where your shelf is deep or thin.</h2></div></div><p class="taste-basis" role="status">From ${balance.linkedBottles} linked owned ${balance.linkedBottles===1?'bottle':'bottles'}${balance.unlinked?` · ${balance.unlinked} not linked yet, so not counted`:''}.</p>${family}<div class="insights-grid">${workhorses}${sole}${neighbours}</div><p class="data-note">Computed on this device from your bottles' profiles and journal. “Listed for” is guidance, not a promise; close neighbours share listed notes on paper — it does not mean they smell the same. Your demo wardrobe is not counted; nothing extra is stored.</p></section>`;
}
async function deliverShareCard({card,draw,fileName,size,title,text,emptyToast}) {
  if(!card.hasData){toast(emptyToast);return;}
  try{
    const canvas=document.createElement('canvas');
    canvas.width=size.width;canvas.height=size.height;
    draw(canvas.getContext('2d'));
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('card unavailable');
    const file=new File([blob],fileName,{type:'image/png'});
    if(navigator.canShare?.({files:[file]})){
      await navigator.share({files:[file],title,text});
      toast('Share card ready.');
    }else{
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download=fileName;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      toast('Share card downloaded — made on this device, nothing uploaded.');
    }
  }catch(error){
    if(error?.name!=='AbortError')toast('Your share card could not be made on this browser.');
  }
}
async function shareTasteCard() {
  const m=await import('./share-card.mjs');
  const card=m.buildShareCard({catalogue,collection:ownedRecords(),journal,wishlist});
  deliverShareCard({card,draw:ctx=>m.drawShareCard(ctx,card),fileName:m.shareCardFileName,size:m.shareCardSize,title:'My Sillage taste profile',text:m.shareCardText(card),emptyToast:'Add a bottle or log a wear first — your share card grows from your shelf.'});
}
async function shareSotdCard(entryId) {
  const m=await import('./share-card.mjs');
  const entry=journal.entries.find(e=>e.id===entryId);
  const record=entry?ownedRecords().find(r=>r.id===entry.recordId):null;
  const catalogueId=entry?.catalogueId||record?.catalogueId;
  const card=m.buildSotdCard({entry,record,catalogue,journal,photo:catalogueId?photos[catalogueId]:null});
  let photoImage=null;
  if(card.photo)photoImage=await new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=card.photo.url;});
  deliverShareCard({card,draw:ctx=>m.drawSotdCard(ctx,card,{photoImage}),fileName:m.sotdCardFileName,size:m.shareCardSize,title:'My scent of the day',text:m.sotdCardText(card),emptyToast:'Log a wear first — then your scent of the day card is ready to share.'});
}
async function shareWrappedCard() {
  const m=await import('./share-card.mjs');
  const card=m.buildWrappedCard({catalogue,collection:ownedRecords(),journal});
  deliverShareCard({card,draw:ctx=>m.drawWrappedCard(ctx,card),fileName:m.wrappedCardFileName,size:m.shareCardSize,title:'My Sillage wrapped',text:m.wrappedCardText(card),emptyToast:'Log a wear first — your wrapped card grows from your journal.'});
}
function renderScentOfDay(){
  const pick=scentOfTheDay(catalogue);
  if(!pick)return'';
  const f=pick.profile;
  return `<section class="scent-of-day" aria-labelledby="scent-of-day-title"><div class="scent-of-day-art" aria-hidden="true">${bottle(f)}</div><div class="scent-of-day-copy"><p class="eyebrow">SCENT OF THE DAY · ${esc(pick.season.toUpperCase())}</p><h2 id="scent-of-day-title">${esc(f.brand)} ${esc(f.name)}</h2>${pick.headlineNotes.length?`<p class="scent-of-day-notes">${esc(pick.headlineNotes.join(' · '))}</p>`:''}<p class="data-note">${esc(pick.reason)}</p><div class="scent-of-day-actions"><button type="button" class="button small" data-open="${esc(f.id)}">View scent ↗</button><button type="button" class="button outline small" data-share-scent-of-day>Share today's pick ↗</button></div></div></section>`;
}
async function shareScentOfDay(){
  const pick=scentOfTheDay(catalogue);if(!pick)return;
  const text=scentOfTheDayText(pick);
  try{
    if(navigator.share){await navigator.share({title:'Scent of the day — Sillage',text});}
    else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);toast('Today’s pick copied — paste it anywhere.');}
    else toast(text);
  }catch(error){if(error?.name!=='AbortError')toast('Sharing is not available on this browser.');}
}
function renderThisOrThat(){
  const pool=thisOrThatPool({catalogue,collection:ownedRecords(),wishlist,verdicts});
  const head=`<section class="insights this-or-that" aria-labelledby="this-or-that-title"><div class="insights-head"><div><p class="eyebrow">THIS OR THAT</p><h2 id="this-or-that-title">Your shelf, head to head.</h2></div></div>`;
  const foot=`<p class="data-note">Pairs come only from your bottles, wishlist and verdicts you loved or liked, and the tally is your own running score on this device — it is not synced, backed up or shown to anyone else. There are no other voters; that is the point.</p></section>`;
  if(pool.length<2)
    return `${head}<div class="empty"><h2>Two scents make a match.</h2><p>Add two bottles, wishlist scents or verdicts you love or like, and Sillage will pair them up for a daily head-to-head.</p><div class="empty-actions"><button class="button small" data-go="collection">Add a bottle ↗</button><button class="button outline small" data-go="explore">Explore scents ↗</button></div></div>${foot}`;
  const pair=thisOrThatPair(pool,new Date(),thisOrThatRound);
  const standings=thisOrThatStandings(thisOrThatState,pool);
  const option=f=>`<button type="button" class="poll-option" data-poll-winner="${esc(f.id)}" aria-label="Pick ${esc(f.brand)} ${esc(f.name)}"><span class="poll-art" aria-hidden="true">${bottle(f)}</span><span class="card-brand">${esc(f.brand)}</span><span class="poll-name">${esc(f.name)}</span>${editionLine(f)?`<span class="concentration">${esc(editionLine(f))}</span>`:''}</button>`;
  return `${head}<p class="poll-question" id="poll-question">Which would you reach for today?</p><div class="poll-pair" role="group" aria-labelledby="poll-question">${option(pair[0])}<span class="poll-versus" aria-hidden="true">or</span>${option(pair[1])}</div><div class="poll-actions"><button type="button" class="button outline small" data-poll-next>Another pair ↻</button>${standings.played?`<span class="poll-played" role="status">${standings.played} ${standings.played===1?'call':'calls'} made by you</span>`:''}</div>${standings.rows.length?`<h3 class="poll-standings-title">Your most-picked</h3><ol class="poll-standings">${standings.rows.map(row=>`<li><span>${esc(row.profile.brand)} ${esc(row.profile.name)}</span><b>${row.wins} ${row.wins===1?'win':'wins'}</b></li>`).join('')}</ol>`:''}${foot}`;
}
async function shareVerdictCard(id){
  const profile=findProfile(catalogue,id),card=buildVerdictCard(profile,verdictFor(verdicts,id,profile?.aliases));
  if(!card){toast('Leave a verdict first — then it is yours to share.');return;}
  try{
    const canvas=document.createElement('canvas');
    canvas.width=verdictCardSize.width;canvas.height=verdictCardSize.height;
    drawVerdictCard(canvas.getContext('2d'),card);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('card unavailable');
    const file=new File([blob],verdictCardFileName,{type:'image/png'});
    if(navigator.canShare?.({files:[file]})){
      await navigator.share({files:[file],title:'My Sillage verdict',text:verdictCardText(card)});
      toast('Verdict card ready.');
    }else{
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download=verdictCardFileName;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      toast('Verdict card downloaded — your note stayed private.');
    }
  }catch(error){if(error?.name!=='AbortError')toast('Your verdict card could not be made on this browser.');}
}
function downloadListExport(format){
  const lists=listExport({catalogue,collection:ownedRecords(),wishlist,verdicts,journal});
  const total=lists.owned.length+lists.wishlist.length+lists.verdicts.length;
  if(!total){toast('Add a bottle, wishlist scent or verdict first — then the list writes itself.');return;}
  const markdown=format==='markdown';
  const blob=new Blob([markdown?listExportMarkdown(lists):listExportCsv(lists)],{type:markdown?'text/markdown':'text/csv'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=markdown?'sillage-my-scents.md':'sillage-my-scents.csv';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  toast(markdown?'List downloaded as Markdown — paste it anywhere.':'List downloaded as CSV for a spreadsheet.');
}
function renderJournal() {
  const records=ownedRecords().filter(r=>r.productType==='fragrance'),headline=journalHeadline(records,journal,{catalogue});
  $('#main').innerHTML=`<div class="view-enter">${intro('A wardrobe with a story.','Remember what you wore, discover your favourites, and keep your rotation moving.','YOUR JOURNAL')}${records.length||headline.wears||verdictTotal(verdicts)?`<div class="journal-stats"><span><b>${headline.wears}</b> wears logged</span><span><b>${headline.bottlesWorn}</b> bottles worn</span><span><b>${headline.notWorn}</b> not worn yet</span><span><b>${headline.rated45}</b> rated 4–5 stars</span>${verdictTotal(verdicts)?`<span><b>${verdictTotal(verdicts)}</b> verdicts · ${verdictOptions.filter(([id])=>verdictCounts(verdicts)[id]).map(([id,label])=>`${verdictCounts(verdicts)[id]} ${label.toLowerCase()}`).join(' · ')}</span>`:''}</div>`:''}${checkInCard()}${journal.entries.length?'<div id="scent-calendar"></div>':''}<div id="insights-slot"></div>${renderTasteProfile()}${renderShelfBalance(records)}${renderThisOrThat()}${journal.entries.length?`<div class="journal-filters"><label>Find a wear<input id="journal-search" type="search" placeholder="Bottle, brand or note" value="${esc(journalQuery)}"></label><label>Occasion<select id="journal-occasion">${selectOptions(occasions,journalOccasion,'Any occasion')}</select></label><label>Date<input id="journal-date" type="date" value="${esc(journalDate)}"></label><button class="button outline small" data-reset-journal>Reset filters</button></div>`:''}<div id="journal-results"></div><p class="data-note">Log a wear from My Collection or an owned fragrance profile. Ratings and recent wears gently influence daily picks after weather and occasion fit. Your journal and ratings are included in backups.</p></div>`;
  $('#journal-search').addEventListener('input',e=>{journalQuery=e.target.value;renderJournalResults();});
  $('#journal-occasion').addEventListener('change',e=>{journalOccasion=e.target.value;renderJournalResults();});
  $('#journal-date').addEventListener('change',e=>{journalDate=e.target.value;renderJournalResults();});
  renderJournalResults();wireCheckIn();paintCal();paintInsights(records);
}
function paintCal(focus) {
  loadCal().then(m=>{const host=$('#scent-calendar');if(!host||state.view!=='journal')return;
    host.innerHTML=m.scentCalendarHtml(journal,{...(calView||{}),catalogue});
    if(focus){const el=host.querySelector(focus);(el&&!el.disabled?el:host.querySelector('.cal-month'))?.focus({preventScroll:true});}});
}
function wearMeta(e) {
  const parts=[];
  if(Number.isInteger(e.compliments)&&e.compliments>0) parts.push(`${e.compliments} compliment${e.compliments===1?'':'s'}`);
  if(Number.isInteger(e.sprays)&&e.sprays>0) parts.push(`${e.sprays} spray${e.sprays===1?'':'s'}`);
  if(typeof e.longevityHours==='number'&&e.longevityHours>0) parts.push(`lasted ~${e.longevityHours}h`);
  return parts.length?`<p>${parts.join(' · ')}</p>`:'';
}
function renderJournalResults() {
  // "Bottle, brand or note": the profile's notes and the usual
  // shorthand count, not only the wearer's own note text.
  const entries=journal.entries.filter(e=>{const p=findProfile(catalogue,e.catalogueId);return matchesSearch([e.name,e.brand,searchAliasText(e.brand,e.name),e.note,...(p?notesOf(p):[])].join(' '),journalQuery)&&(!journalOccasion||e.occasion===journalOccasion)&&(!journalDate||localDay(e.when)===journalDate);}).sort((a,b)=>b.when.localeCompare(a.when));
  $('#journal-results').innerHTML=entries.length?`<p class="results-heading" role="status">${entries.length} ${entries.length===1?'wear':'wears'}</p><div class="journal-list">${entries.map(e=>`<article class="journal-entry"><div><p class="eyebrow">${esc(new Date(e.when).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}))}</p><p class="card-brand">${esc(e.brand)}</p><h2>${esc(e.name)}</h2><p>${esc(e.occasion)} · ${esc(e.weather)}</p>${e.note?`<p>${esc(e.note)}</p>`:''}${wearMeta(e)}</div><div class="journal-entry-actions">${localDay(e.when)===localDay()?`<button class="text-button" data-share-sotd="${esc(e.id)}">Share scent of the day</button>`:''}<button class="text-button" data-edit-wear="${esc(e.id)}">Edit wear</button><button class="text-button remove-owned" data-remove-wear="${esc(e.id)}">Remove</button></div></article>`).join('')}</div>`:journal.entries.length?'<div class="empty"><h2>No wears in this view yet.</h2><p>Try another search, occasion or date.</p><button class="button outline" data-reset-journal>Reset filters</button></div>':'<div class="empty"><h2>No wears logged yet.</h2><p>Your first entry takes ten seconds, and it is what makes insights and daily picks personal.</p><button class="button" data-go="collection">Log today\'s wear ↗</button></div>';
}
function editWear(id) {
  const entry=journal.entries.find(e=>e.id===id);if(!entry)return;
  $('#dialog-content').innerHTML=`<div class="dialog-head"><span>YOUR JOURNAL</span><button class="close-dialog" data-close aria-label="Close wear editor">×</button></div><div class="owned-form-wrap"><h2 id="dialog-title">${esc(entry.name)}</h2><form id="wear-form"><label class="form-field">Date<input name="date" type="date" required max="${localDay()}" value="${localDay(entry.when)}"></label><label class="form-field">Occasion<select name="occasion">${selectOptions(occasions,entry.occasion)}</select></label><label class="form-field">Your note<textarea name="note" maxlength="3000" rows="4">${esc(entry.note)}</textarea></label><label class="form-field">Compliments<input name="compliments" type="number" min="0" max="999" step="1" inputmode="numeric" value="${entry.compliments??''}"></label><label class="form-field">Sprays<input name="sprays" type="number" min="0" max="999" step="1" inputmode="numeric" value="${entry.sprays??''}"></label><label class="form-field">Longevity (hours)<input name="longevityHours" type="number" min="0" max="48" step="0.5" inputmode="decimal" value="${entry.longevityHours??''}"></label><button class="button">Save wear</button><p id="wear-error" role="status"></p></form></div>`;
  $('#wear-form').addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.target),date=String(data.get('date'));if(!/^\d{4}-\d\d-\d\d$/.test(date)||date>localDay()){$('#wear-error').textContent='Choose today or an earlier date.';return;}
    const parseCount=value=>{const v=String(value??'').trim();if(!v)return undefined;const n=Number(v);return Number.isInteger(n)&&n>=0&&n<=999?n:null;};
    const compliments=parseCount(data.get('compliments')),sprays=parseCount(data.get('sprays'));
    const longevityRaw=String(data.get('longevityHours')??'').trim();
    const longevityHours=longevityRaw?Number(longevityRaw):undefined;
    if(longevityHours!==undefined&&(!Number.isFinite(longevityHours)||longevityHours<=0||longevityHours>48)){$('#wear-error').textContent='Longevity must be between 0 and 48 hours.';return;}
    if(compliments===null){$('#wear-error').textContent='Compliments must be a whole number between 0 and 999.';return;}
    if(sprays===null){$('#wear-error').textContent='Sprays must be a whole number between 0 and 999.';return;}
    const updated={...entry,when:date===localDay(entry.when)?entry.when:new Date(date+'T12:00:00').toISOString(),occasion:String(data.get('occasion')),note:String(data.get('note')).trim()};
    if(compliments===undefined)delete updated.compliments;else updated.compliments=compliments;
    if(sprays===undefined)delete updated.sprays;else updated.sprays=sprays;
    if(longevityHours===undefined)delete updated.longevityHours;else updated.longevityHours=longevityHours;
    if(journal.entries.some(e=>e.id!==id&&e.recordId===entry.recordId&&localDay(e.when)===date)){$('#wear-error').textContent='This bottle is already logged on that date.';return;}
    const next={...journal,entries:journal.entries.map(e=>e.id===id?updated:e)};if(storeJournal(next)){$('#detail').close();render();toast('Wear updated.');}
  });
  if(!$('#detail').open)$('#detail').showModal();$('#detail').scrollTop=0;
}
document.addEventListener('change',event=>{
  if(!event.target.matches('[data-rating]'))return;
  const id=event.target.dataset.rating,rating=Number(event.target.value);if(!ownedRecords().some(r=>r.id===id)||!Number.isInteger(rating)||rating<0||rating>5)return;
  const ratings={...journal.ratings};if(rating)ratings[id]=rating;else delete ratings[id];
  if(storeJournal({...journal,ratings})){toast(rating?'Rating saved.':'Rating cleared.');if(state.view==='recommend')renderRecommendations();}
});
let accountSync=null,syncInfo={state:'local',message:'Saved on this device',remote:null};
let supabaseSync=null,syncLoad=null;
let authSession=null,authMessage='';
// Sync is optional, so its code is too: signed-out visits never
// download it. Until then the footer reads "Saved on this device".
const syncPlausible=()=>{
  try{
    const params=new URLSearchParams(`${location.search}&${location.hash.replace(/^#\/?/,'')}`);
    if(params.has('code')||params.has('access_token')||params.has('refresh_token'))return true;
  }catch{}
  try{
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(typeof key==='string'&&key.startsWith('sb-')&&key.endsWith('-auth-token'))return true;
    }
  }catch{}
  return false;
};
function loadSyncTools(){
  if(!syncLoad)syncLoad=Promise.all([import('./sync.mjs'),import('./supabase-sync.mjs')])
    .then(([sync,supa])=>{supabaseSync=supa.createSupabaseSync();startAccountSync(sync.AccountSync);})
    .catch(()=>{syncLoad=null;});
  return syncLoad;
}
const syncSnapshot=()=>makeSyncPayload(ownedRecords(),state.saved,journal,wishlist,verdicts);
function changesFromRecords(records){const ids=new Map(records.map(r=>[r.id,r])),changes=emptyChanges(),seedIds=new Set(collectionSeed.map(r=>r.id));for(const seed of collectionSeed){if(ids.has(seed.id)){changes.edits[seed.id]=ids.get(seed.id);changes.bases[seed.id]=seed;}else changes.removed.push(seed.id);}changes.added=records.filter(r=>!seedIds.has(r.id));return changes;}
async function applyAccountCopy(payload){
  if(!validSyncPayload(payload))throw Error('The account copy could not be validated. Your device data has not changed.');
  // Payloads from older clients omit wishlist/verdicts entirely; absent
  // means "not carried", not "empty" — keep this device's copies and let
  // the next push carry them up instead of wiping them here.
  const incomingWishlist=Array.isArray(payload.wishlist)?normaliseWishlist(payload.wishlist):wishlist;
  const previous=makeBackup(collectionChanges,state.saved,{...state.context,weatherMode,locationMode,location:weatherLocation,weather:manualWeather},new Date(),journal,wishlist,verdicts);
  localStorage.setItem('sillage-sync-recovery-v1',JSON.stringify(previous));
  const incomingVerdicts=payload.verdicts===undefined?verdicts:normaliseVerdicts(payload.verdicts);
  const changes=changesFromRecords(withoutDemoRecords(payload.records)),backup=makeBackup(changes,payload.saved,{...state.context,weatherMode,locationMode,location:weatherLocation,weather:manualWeather},new Date(),withoutDemoJournal(payload.journal),incomingWishlist,incomingVerdicts);
  restoreBackup(localStorage,backup);collectionChanges=changes;state.saved=payload.saved.filter(id=>findProfile(catalogue,id));journal=normaliseJournal(withoutDemoJournal(payload.journal));wishlist=incomingWishlist;verdicts=incomingVerdicts;pruneDemoForReal();render();
}
function queueAccountSync(){accountSync?.changed();}
function syncPanel(){
  const remote=syncInfo.remote?.payload,local=syncSnapshot();
  const authBlock=authSession?`<p>Signed in as ${esc(authSession.user.email||'your account')}.</p><div class="sync-actions"><button class="button outline small" data-auth-signout>Sign out</button><button class="button outline small" data-delete-synced>Delete synced data</button></div><p class="hint">Deleting removes the copy stored on your account, deletes any community votes you cast, and signs you out. Bottles on this device stay unless you clear them yourself; download a backup first if you want one.</p>`:`<label class="form-field">Email for sign-in<input id="auth-email" type="email" inputmode="email" autocomplete="email" maxlength="200" placeholder="you@example.com"></label><div class="sync-actions"><button class="button small" data-auth-email>Email me a sign-in link</button><button class="button outline small" data-auth-google>Continue with Google</button></div><p class="hint">Signing in is optional. It only turns on sync across your devices — Sillage works the same without it.</p>`;
  return `<section class="sync-panel"><h3>Your account, across devices</h3><p role="status">${esc(syncInfo.message)}</p>${authMessage?`<p role="status">${esc(authMessage)}</p>`:''}${authBlock}${syncInfo.state==='conflict'?`<p>This device: ${local.records.length} bottles · ${local.journal.entries.length} wears.<br>Account copy: ${remote?.records?.length||0} bottles · ${remote?.journal?.entries?.length||0} wears.</p><p>Choose the copy to keep. Using the account copy saves a recovery backup of this device’s previous data.</p><div class="sync-actions"><button class="button small" data-sync-choice="cloud">Use account copy</button><button class="button outline small" data-sync-choice="device">Keep this device’s copy</button></div>`:'<button class="button outline small" data-sync-now>Sync now ↻</button>'}<p class="hint">Collection entries, notes, saved discoveries, wishlist, verdicts and wear history sync to your signed-in account. Weather settings and location permissions stay on this device.</p><button class="text-button" data-recovery-backup>Download previous device copy ↓</button></section>`;
}
async function sendSignInLink(){
  await loadSyncTools();if(!supabaseSync){authMessage='Account sync is unavailable on this copy of Sillage.';updateSyncStatus(syncInfo);return;}
  const email=$('#auth-email')?.value.trim()||'';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){authMessage='Enter an email address to receive a sign-in link.';updateSyncStatus(syncInfo);return;}
  authMessage='Sending your sign-in link…';updateSyncStatus(syncInfo);
  const {error}=await supabaseSync.signInWithOtp(email);
  authMessage=error?error.message:'Check your email for a sign-in link. It signs you in on this device.';
  updateSyncStatus(syncInfo);
}
async function signInWithGoogle(){
  await loadSyncTools();if(!supabaseSync){authMessage='Account sync is unavailable on this copy of Sillage.';updateSyncStatus(syncInfo);return;}
  authMessage='Opening Google sign-in…';updateSyncStatus(syncInfo);
  const {error}=await supabaseSync.signInWithOAuth('google');
  if(error){authMessage=error.message;updateSyncStatus(syncInfo);}
}
async function deleteSyncedData(){
  await loadSyncTools();if(!supabaseSync){authMessage='Account sync is unavailable on this copy of Sillage.';updateSyncStatus(syncInfo);return;}
  if(!confirm('Delete the copy of your collection stored on your account and sign out? Data on this device stays.'))return;
  authMessage='Deleting your synced data…';updateSyncStatus(syncInfo);
  const {error}=await supabaseSync.deleteSyncedData();
  if(error){authMessage=error.message;}
  else{authSession=null;localStorage.removeItem('sillage-sync-meta-v1');loadVotes().then(m=>m.forgetAllVotes()).catch(()=>{});authMessage='Synced data and community votes deleted and signed out. Your collection on this device is unchanged.';}
  updateSyncStatus(syncInfo);
}
async function signOutAccount(){
  await loadSyncTools();if(!supabaseSync){authMessage='Account sync is unavailable on this copy of Sillage.';updateSyncStatus(syncInfo);return;}
  const {error}=await supabaseSync.signOut();
  loadVotes().then(m=>m.forgetPendingVotes()).catch(()=>{});
  authSession=null;
  authMessage=error?error.message:'Signed out. Your data stays on this device.';
  updateSyncStatus(syncInfo);queueAccountSync();
}
function updateSyncStatus(info){syncInfo=info;const footer=$('#sync-status');if(footer)footer.textContent=info.message;const badge=$('#privacy-badge');if(badge)badge.textContent=authSession?'Sync on · private account':'Browser-local data';if($('#sync-panel'))$('#sync-panel').innerHTML=syncPanel();}
function startAccountSync(AccountSync){accountSync=new AccountSync({snapshot:syncSnapshot,apply:applyAccountCopy,storage:localStorage,fetcher:supabaseSync.fetcher,hasLocalEdits:()=>!!(collectionChanges.added.length||collectionChanges.removed.length||Object.keys(collectionChanges.edits).length||state.saved.length||journal.entries.length||Object.keys(journal.ratings).length||wishlist.length||verdictTotal(verdicts)),onStatus:updateSyncStatus});supabaseSync.onAuthStateChange(session=>{authSession=session;authMessage='';updateSyncStatus(syncInfo);queueAccountSync();});accountSync.run();window.addEventListener('online',()=>accountSync.run());setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)accountSync.run();},30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')accountSync.run();});}
function downloadRecovery(){const text=localStorage.getItem('sillage-sync-recovery-v1');if(!text){toast('There is no previous device copy yet.');return;}const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='Sillage-recovery-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
let offlineSupport=null,offlineInfo={message:'Preparing offline access…',installable:false,installed:false,update:false},updateDismissed=false;
function offlinePanel(){
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  const install=offlineInfo.installed?'<p>You are using the installed app.</p>'
    :offlineInfo.installable?'<div class="sync-actions"><button class="button small" data-install-app>Install Sillage ↗</button><button class="button outline small" data-dismiss-install>Not now</button></div>'
    :ios?'<p>On iPhone or iPad, open Sillage in Safari, tap Share, then Add to Home Screen.</p>'
    :'<p>On Android or desktop, use your browser’s Install app option when it offers one.</p>';
  return `<section><h3>Sillage on your home screen</h3><p role="status">${esc(offlineInfo.message)}</p>${install}${offlineInfo.update?'<button class="button outline small" data-apply-update>Update Sillage &amp; reload ↻</button>':''}<p class="hint">Open Sillage online once to prepare it. Collection browsing, manual recommendations, ratings, community votes you have cast and wear logging work offline. Live weather, account sync and sending votes need a connection. Keep this device secure: its saved collection and offline copy remain available on this device.</p></section>`;
}
// Install and update offers live in a slim banner, not only inside
// Data & backup; dismissing install snoozes it, dismissing an update
// hides it for this visit only.
function renderPwaBanner(){
  const banner=$('#pwa-status');if(!banner)return;
  if(offlineInfo.update&&!updateDismissed)
    banner.innerHTML='<span>A new version of Sillage is ready.</span><span class="pwa-actions"><button class="button small" data-apply-update>Update &amp; reload ↻</button><button class="text-button" data-dismiss-update>Later</button></span>';
  else if(offlineInfo.installable&&!offlineInfo.installed)
    banner.innerHTML='<span>Install Sillage for offline use and a home-screen shortcut.</span><span class="pwa-actions"><button class="button small" data-install-app>Install ↗</button><button class="text-button" data-dismiss-install>Not now</button></span>';
  else{banner.hidden=true;banner.innerHTML='';return;}
  banner.hidden=false;
}
function startOfflineSupport(){
  offlineSupport=new OfflineSupport(info=>{offlineInfo=info;if($('#offline-panel'))$('#offline-panel').innerHTML=offlinePanel();renderPwaBanner();});
  offlineSupport.start();renderPwaBanner();
  let wasOffline=!navigator.onLine,onlineTimer;
  const update=()=>{
    const banner=$('#connection-status');
    if(banner){
      clearTimeout(onlineTimer);
      if(!navigator.onLine){banner.textContent='Offline · your collection and journal are available. Changes sync when you reconnect.';banner.hidden=false;wasOffline=true;}
      else if(wasOffline){banner.textContent='Back online · changes will sync.';banner.hidden=false;wasOffline=false;onlineTimer=setTimeout(()=>{banner.hidden=true;},4000);}
      else banner.hidden=true;
    }
    if(state.view==='recommend')renderRecommendations();
  };
  window.addEventListener('online',update);window.addEventListener('offline',update);update();
}
function reset() {Object.assign(state,{query:'',notes:[],noteMode:'any',noteTier:'',accord:'',excludeAccord:'',excludeNotes:'',weather:'',occasion:'',brand:'',family:'',concentration:'',season:'',timeOfDay:'',vibe:'',minLongevity:'',minSillage:'',shelf:'all',verdict:'',yearFrom:'',yearTo:'',category:'all',limit:12});renderExplorer();}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-install-app'))offlineSupport?.install();
  else if(b.hasAttribute('data-dismiss-install'))offlineSupport?.dismissInstall();
  else if(b.hasAttribute('data-dismiss-update')){updateDismissed=true;renderPwaBanner();}
  else if(b.hasAttribute('data-apply-update'))offlineSupport?.applyUpdate();
  else if(b.hasAttribute('data-sync-now'))loadSyncTools().then(()=>accountSync?.run());
  else if(b.hasAttribute('data-auth-email'))sendSignInLink();
  else if(b.hasAttribute('data-auth-google'))signInWithGoogle();
  else if(b.hasAttribute('data-auth-signout'))signOutAccount();
  else if(b.hasAttribute('data-delete-synced'))deleteSyncedData();
  else if(b.dataset.syncChoice)accountSync?.resolve(b.dataset.syncChoice);
  else if(b.hasAttribute('data-recovery-backup'))downloadRecovery();
  else if(b.dataset.calNav){const step=+b.dataset.calNav,now=new Date(),base=calView||{year:now.getFullYear(),month:now.getMonth()},d=step?new Date(base.year,base.month+step,1):new Date();calView={year:d.getFullYear(),month:d.getMonth()};paintCal(`[data-cal-nav="${step}"]`);}
  else if(b.dataset.calDay){calView={...calView,selected:b.dataset.calDay};paintCal(`[data-cal-day="${b.dataset.calDay}"]`);}
  else if(b.dataset.calFilter){journalDate=b.dataset.calFilter;journalQuery='';journalOccasion='';renderJournal();$('#journal-results')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  else if(b.dataset.insightsPeriod) {insightsPeriod=b.dataset.insightsPeriod;try{localStorage.setItem('sillage-insights-period-v1',insightsPeriod);}catch{}renderJournal();}
  else if(b.hasAttribute('data-share-card'))shareTasteCard();
  else if(b.dataset.shareSotd)shareSotdCard(b.dataset.shareSotd);
  else if(b.hasAttribute('data-share-wrapped'))shareWrappedCard();
  else if(b.hasAttribute('data-share-scent-of-day'))shareScentOfDay();
  else if(b.dataset.shareVerdict)shareVerdictCard(b.dataset.shareVerdict);
  else if(b.hasAttribute('data-ugc-prompt')) {
    const slot=$('#ugc-photo-slot');
    const go=()=>{slot.scrollIntoView({block:'center'});slot.querySelector('input,button')?.focus({preventScroll:true});};
    if(slot?.innerHTML)go();
    else setTimeout(()=>slot?.innerHTML?go():toast('Photo submissions are not open yet.'),900);
  }
  else if(b.hasAttribute('data-open-backup'))dataBackup();
  else if(b.dataset.exportList)downloadListExport(b.dataset.exportList);
  else if(b.dataset.pollWinner){thisOrThatState=recordThisOrThatVote(thisOrThatState,b.dataset.pollWinner);persistThisOrThat();thisOrThatRound+=1;renderJournal();toast('Your call is in — next pair.');}
  else if(b.hasAttribute('data-poll-next')){thisOrThatRound+=1;renderJournal();}
  else if(b.hasAttribute('data-dismiss-checkin')) {try{localStorage.setItem('sillage-checkin-dismissed-v1',localDay());}catch{}render();}
  else if(b.hasAttribute('data-verdict-value')) {
    const id=b.dataset.verdictFor,value=b.dataset.verdictValue;
    try{verdicts=setVerdict(verdicts,id,value);}catch(error){toast(error.message);return;}
    const stored=persistVerdicts();
    toast(!stored?'Saved for this visit. Browser storage is unavailable.':value?`Verdict saved: ${verdictLabels[value]}.`:'Verdict cleared.');
    if($('#detail').open)openDetail(id);
    if(state.view==='explore'&&$('#results'))renderResults();
    if(state.view==='journal')renderJournal();
  }
  else if(b.dataset.logWear) wearToday(b.dataset.logWear);
  else if(b.dataset.editWear) editWear(b.dataset.editWear);
  else if(b.dataset.removeWear) {const next={...journal,entries:journal.entries.filter(e=>e.id!==b.dataset.removeWear)};const before=journal;if(storeJournal(next)){journalUndo=before;renderJournal();toast('Wear removed.');const undo=document.createElement('button');undo.textContent='Undo';undo.dataset.undoWear='';$('#toast').append(undo);}}
  else if(b.hasAttribute('data-undo-wear')&&journalUndo){if(storeJournal(journalUndo)){journalUndo=null;render();toast('Wear restored.');}}
  else if(b.hasAttribute('data-reset-journal')){journalQuery='';journalOccasion='';journalDate='';renderJournal();}
  else if(b.hasAttribute('data-dismiss-first-run')) {try{localStorage.setItem(firstRunTools?.firstRunKey||'sillage-first-run-v1','dismissed');}catch{}render();}
  else if(b.dataset.view) go(b.dataset.view);
  else if(b.dataset.go) {$('#detail').close();go(b.dataset.go);}
  else if(b.dataset.open) openDetail(b.dataset.open);
  else if(b.dataset.weatherMode) {weatherMode=b.dataset.weatherMode;if(weatherMode==='manual'){++locationRequest;locationBusy=false;state.context.weather=manualWeather;}persistDay();renderRecommendations();if(weatherMode==='live')refreshWeather();}
  else if(b.hasAttribute('data-refresh-weather')) {weatherMode='live';persistDay();locationMode==='device'?useDeviceLocation():refreshWeather();}
  else if(b.hasAttribute('data-use-location')) useDeviceLocation();
  else if(b.hasAttribute('data-change-city')) {cityOpen=!cityOpen;++cityRequest;cityBusy=false;cityResults=[];cityError='';renderRecommendations();$('#city-query')?.focus();}
  else if(b.hasAttribute('data-city-index')) {const city=cityResults[Number(b.dataset.cityIndex)];if(city){++locationRequest;locationBusy=false;locationFailure='';locationMode='place';weatherLocation=city;weatherSnapshot=null;cityOpen=false;cityResults=[];weatherMode='live';persistDay();refreshWeather(true);}}
  else if(b.dataset.recScope) {recommendationScope=b.dataset.recScope;renderRecommendations();}
  else if(b.dataset.ownedOpen) openOwnedDetail(b.dataset.ownedOpen);
  else if(b.dataset.editOwned) editOwned(b.dataset.editOwned);
  else if(b.hasAttribute('data-demo-try')) tryDemoWardrobe();
  else if(b.hasAttribute('data-demo-clear')) clearDemoWardrobe();
  else if(b.hasAttribute('data-demo-replace')) replaceDemoWardrobe();
  else if(b.hasAttribute('data-new-owned')) editOwned();
  else if(b.hasAttribute('data-bulk-import')) openBulkImport();
  else if(b.dataset.addOwned) addOwnedProfile(b.dataset.addOwned);
  else if(b.dataset.removeOwned) removeOwned(b.dataset.removeOwned);
  else if(b.hasAttribute('data-undo-owned')) undoOwned();
  else if(b.dataset.addWishlist) addWishlistProfile(b.dataset.addWishlist);
  else if(b.dataset.editWishlist) editWishlist(b.dataset.editWishlist);
  else if(b.hasAttribute('data-new-wishlist')) editWishlist();
  else if(b.dataset.removeWishlist) removeWishlist(b.dataset.removeWishlist);
  else if(b.hasAttribute('data-undo-wishlist')) undoWishlist();
  else if(b.hasAttribute('data-reset-collection')) {collectionQuery='';collectionFilter='all';collectionGroup='';collectionOccasion='';collectionLimit=12;renderCollection();}
  else if(b.dataset.collectionFilter) {collectionFilter=b.dataset.collectionFilter;collectionLimit=12;renderCollection();}
  else if(b.dataset.compare) toggleCompare(b.dataset.compare);
  else if(b.dataset.save) toggleSaved(b.dataset.save);
  else if(b.hasAttribute('data-apply-filters')) {$('#filters').classList.remove('open');$('#filter-toggle').setAttribute('aria-expanded','false');$('#filter-toggle').focus();}
  else if(b.dataset.suggest) {state.query=b.dataset.suggest;state.limit=12;const input=$('#search');if(input)input.value=state.query;renderResults();input?.focus();}
  else if(b.hasAttribute('data-reset')) reset();
  else if(b.dataset.noteOpen) openNote(b.dataset.noteOpen);
  else if(b.hasAttribute('data-note-clear')) {selectedNote='';noteLimit=12;renderNotesResults();}
  else if(b.hasAttribute('data-note-clear-search')) {noteQuery='';const input=$('#note-search');if(input)input.value='';renderNotesResults();}
  else if(b.hasAttribute('data-note-more')) {noteLimit+=12;renderNotesResults();}
  else if(b.dataset.note) {
    const note=b.dataset.note;state.notes=state.notes.includes(note)?state.notes.filter(n=>n!==note):[...state.notes,note];state.limit=12;b.classList.toggle('selected',state.notes.includes(note));b.setAttribute('aria-pressed',state.notes.includes(note));renderResults();
  }
  else if(b.dataset.noteMode) {state.noteMode=b.dataset.noteMode;state.limit=12;renderExplorer();}
  else if(b.hasAttribute('data-note-tier')) {state.noteTier=b.dataset.noteTier;state.limit=12;renderExplorer();}
  else if(b.dataset.category) {state.category=b.dataset.category;state.limit=12;document.querySelectorAll('[data-category]').forEach(el=>{el.classList.toggle('active',el.dataset.category===state.category);el.setAttribute('aria-pressed',el.dataset.category===state.category);});renderResults();}
  else if(b.hasAttribute('data-clear-compare')) {state.compare=[];compareQuery='';if(state.view==='compare')history.replaceState(null,'',compareHashOf([]));render();}
  else if(b.hasAttribute('data-compare-diff')) {compareDiffOnly=!compareDiffOnly;renderCompare();$('[data-compare-diff]')?.focus();}
  else if(b.hasAttribute('data-share-compare')) shareCompare();
  else if(b.dataset.shareScent) shareScent(b.dataset.shareScent);
  else if(b.hasAttribute('data-close')) $('#detail').close();
  else if(b.id==='about-button') about();
  else if(b.id==='data-button') dataBackup();
});
document.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement&&event.target.classList.contains('bottle-photo')) event.target.parentElement.classList.add('image-failed');},true);
$('#detail').addEventListener('click',e=>{if(e.target===$('#detail')){const r=$('#detail').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('#detail').close();}});
$('#detail').addEventListener('close',()=>{if(detailOpenId&&location.hash===scentHash(detailOpenId))history.replaceState(null,'',`#${state.view}`);detailOpenId='';});
$('.brand').addEventListener('click',e=>{e.preventDefault();go('collection');});
window.addEventListener('hashchange',()=>{
  if(isScentHash()){const id=parseScentHash(location.hash,catalogue);if(id){openDetail(id);}else{history.replaceState(null,'','#explore');state.view='explore';render();toast('That scent link is no longer in the catalogue.');}return;}
  if($('#detail').open)$('#detail').close();
  if(isCompareHash()){loadCompare().then(m=>{const shared=m.parseCompareHash(location.hash,catalogue);if(shared){state.view='compare';state.compare=shared.ids;render();window.scrollTo({top:0,behavior:'instant'});}});return;}
  const view=location.hash.slice(1);if(views.includes(view)){state.view=view;render();window.scrollTo({top:0,behavior:'instant'});}
});
let catalogueComplete=false,catalogueDetailsPromise=null,detailOpenId='',catalogueVersion='';
function loadCatalogueDetails(){
  if(catalogueComplete)return Promise.resolve();
  if(!catalogueDetailsPromise)catalogueDetailsPromise=(async()=>{
    try{
      const response=await fetch('./catalogue-details.json');
      if(!response.ok)throw Error('Catalogue details unavailable');
      const data=await response.json();
      if(!data||typeof data.details!=='object'||!data.details)throw Error('Catalogue details unavailable');
      for(const f of catalogue){const detail=data.details[f.id];if(!detail)continue;const estimated=f.estimated;Object.assign(f,detail);if(estimated?.length)f.estimated=[...new Set([...(detail.estimated||[]),...estimated])];}
      catalogueComplete=!catalogueVersion||data.version===catalogueVersion;
      if(!catalogueComplete)catalogueDetailsPromise=null;
    }catch{catalogueDetailsPromise=null;}
  })();
  return catalogueDetailsPromise;
}
function prefetchCatalogueDetails(){
  if(catalogueComplete||navigator.connection?.saveData)return;
  if(globalThis.requestIdleCallback)requestIdleCallback(()=>loadCatalogueDetails(),{timeout:5000});
  else setTimeout(()=>loadCatalogueDetails(),3000);
}
async function loadCatalogue(){
  for(const file of ['./catalogue-index.json','./catalogue-all.json']){
    try{
      const response=await fetch(file);
      if(response.ok){const data=await response.json();
        if(data&&Array.isArray(data.fragrances)&&data.count===data.fragrances.length&&data.fragrances.length&&data.fragrances.every(f=>f&&typeof f.id==='string')){catalogueComplete=file.endsWith('catalogue-all.json');catalogueVersion=typeof data.version==='string'?data.version:'';return data.fragrances.map(expandGuidance);}}
    }catch{}
  }
  const response=await fetch('./catalogue.json');if(!response.ok)throw Error('Catalogue unavailable');
  const merged=await response.json();
  const [extraResponse,scentoResponse]=await Promise.all([fetch('./catalogue-extra.json'),fetch('./catalogue-scento.json')]);
  for(const part of [extraResponse,scentoResponse])if(part.ok){const ids=new Set(merged.map(f=>f.id));for(const f of await part.json())if(!ids.has(f.id)){merged.push(f);ids.add(f.id);}}
  catalogueComplete=true;
  return merged;
}
try {
  const cataloguePromise=loadCatalogue();
  const seedsPromise=Promise.all(['./collection.json','./wearing.json','./wishlist.json','./photos-index.json'].map(file=>fetch(file).catch(()=>null)));
  catalogue=await cataloguePromise;
  const [collectionResponse,wearingResponse,wishlistResponse,photoResponse]=await seedsPromise;
  // Each seed is optional dressing around the catalogue: a corrupt or
  // truncated seed file must never take the whole app down with it.
  try {if(wearingResponse?.ok){const guidance=await wearingResponse.json();if(guidance&&typeof guidance==='object'&&!Array.isArray(guidance))catalogue=applyWearingGuidance(catalogue,guidance);}} catch {}
  try {if(collectionResponse?.ok) collectionSeed=(await collectionResponse.json()).records||[];} catch {}
  try {if(wishlistResponse?.ok) {const seed=await wishlistResponse.json();wishlistObservedAt=typeof seed.observedAt==='string'?seed.observedAt:'';wishlistSeed=normaliseWishlist(Array.isArray(seed)?seed:seed.items||[]);}} catch {}
  try {const stored=localStorage.getItem(storageKeys.wishlist);if(stored!==null)wishlist=normaliseWishlist(JSON.parse(stored));else {wishlist=[...wishlistSeed];persistWishlist();}} catch {wishlist=[...wishlistSeed];}
  try {if(photoResponse?.ok){
      const parsed=await photoResponse.json();
      if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
        // Only same-site paths render; anything else is dropped here so
        // tile, credit line and share card agree.
        for(const photo of Object.values(parsed))
          if(photo&&typeof photo==='object'&&photo.path
            &&!(/^(?!\/\/)[a-z0-9._~/-]+$/i.test(photo.path)&&!photo.path.split('/').includes('..')))
            delete photo.path;
        photos=parsed;photosLoaded=true;
      }
    }
  } catch {}
  popularNotes=noteCatalogue(catalogue,{limit:10}).map(n=>n.note);
  if(state.context.note&&!popularNotes.includes(state.context.note))popularNotes=[state.context.note,...popularNotes];
  state.saved=state.saved.filter(id=>findProfile(catalogue,id));
  let linkedScent='',staleScentLink=false;
  if(isCompareHash()){state.view='compare';state.compare=(await loadCompare()).parseCompareHash(location.hash,catalogue)?.ids||[];}
  else if(isScentHash()){state.view='explore';linkedScent=parseScentHash(location.hash,catalogue)||'';if(!linkedScent){staleScentLink=true;history.replaceState(null,'','#explore');}}
  else{const view=location.hash.slice(1);if(views.includes(view))state.view=view;}
  pruneDemoForReal();
  render();
  if(linkedScent)openDetail(linkedScent);
  else if(staleScentLink)toast('That scent link is no longer in the catalogue.');
  try { if(syncPlausible())loadSyncTools(); } catch (error) {  console.error(error);}
  try { startOfflineSupport(); } catch (error) { console.error(error); }
  prefetchCatalogueDetails();
  if(weatherMode==='live')refreshRememberedLocation();
  setInterval(()=>{if(document.visibilityState==='visible'&&weatherMode==='live')refreshWeather();},30*60*1000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&weatherMode==='live'&&(!weatherSnapshot||Date.now()-weatherSnapshot.fetchedAt>20*60*1000))refreshRememberedLocation();});
} catch(error) {
  $('#main').innerHTML='<div class="empty"><h1>The library needs a moment.</h1><p>The catalogue could not be loaded. Refresh to try again.</p><button class="button" id="retry">Try again</button></div>';
  $('#retry').addEventListener('click',()=>location.reload());
}
