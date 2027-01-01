import test from 'node:test';
import assert from 'node:assert/strict';
import {temperatureBand,conditionLabel,contextFromWeather,weatherIsFresh,fetchWeather,searchLocations,validLocation,defaultLocation} from '../dist/weather.mjs';
const snapshot=(temperature,code=0,humidity=50,precipitation=0)=>({current:{temperature_2m:temperature,weather_code:code,relative_humidity_2m:humidity,precipitation,time:'2026-10-28T10:00'},fetchedAt:1000});
test('temperature boundaries match the settings shown in the UI',()=>{
  assert.deepEqual([9.9,10,14.9,15,19.9,20,24.9,25].map(temperatureBand),['Cold','Cool','Cool','Mild','Mild','Warm','Warm','Hot']);
  assert.throws(()=>temperatureBand(null));
});
test('rain supplements temperature; humidity adds no near-empty match tag',()=>{
  const rainy=contextFromWeather(snapshot(28,63,85));
  assert.equal(rainy.weather,'Hot');assert.deepEqual(rainy.weatherTags,['Hot','Rainy']);
  assert.equal(rainy.temperature,28);assert.equal(rainy.dayKey,'2026-10-28');
  assert.deepEqual(contextFromWeather(snapshot(8,3,30)).weatherTags,['Cold']);
});
test('stale or future cached weather is never presented as current',()=>{
  assert(weatherIsFresh({fetchedAt:1000},2000));
  assert(!weatherIsFresh({fetchedAt:1000},1000+3*60*60*1000));
  assert(!weatherIsFresh({fetchedAt:3000},2000));
  assert(!weatherIsFresh(null,2000));
});
test('a valid forecast is decoded, and service errors or malformed data reject cleanly',async()=>{
  const result=await fetchWeather(defaultLocation,async url=>{
    assert(url.includes('api.open-meteo.com/v1/forecast'));
    return {ok:true,json:async()=>snapshot(12)};
  });
  assert.equal(result.current.temperature_2m,12);
  await assert.rejects(fetchWeather(defaultLocation,async()=>({ok:false})));
  await assert.rejects(fetchWeather(defaultLocation,async()=>({ok:true,json:async()=>({current:{temperature_2m:null}})})));
  await assert.rejects(fetchWeather({name:'Invalid'},async()=>{throw Error('must not request');}));
});
test('city search keeps distinct choices and validates coordinates',async()=>{
  const results=await searchLocations('London',async()=>({ok:true,json:async()=>({results:[defaultLocation,{...defaultLocation,country:'Canada',latitude:42.98,longitude:-81.23},{name:'Bad',latitude:200,longitude:0}]})}));
  assert.equal(results.length,2);assert.notEqual(results[0].country,results[1].country);
  assert(!validLocation({name:'Bad',latitude:Infinity,longitude:0}));
  assert.deepEqual(await searchLocations('x',async()=>{throw Error('must not request');}),[]);
});
test('snow is not tagged rainy and unknown codes are not cloudy',()=>{
  const snow=contextFromWeather({current:{temperature_2m:-2,weather_code:73,precipitation:2,relative_humidity_2m:90,time:'2026-12-31T20:00'}});
  assert.deepEqual(snow.weatherTags,['Cold']);
  assert.equal(conditionLabel(-1),'Current conditions');
  assert.equal(conditionLabel(1.5),'Current conditions');
  // WMO codes are a set, not ranges: gaps and beyond-the-end codes are
  // unknown, never drizzle, showers, thunderstorms or a Rainy tag.
  for(const code of [52,54,62,64,72,76,83,84,87,94,97,98,100])
    assert.equal(conditionLabel(code),'Current conditions',String(code));
  assert.equal(conditionLabel(95),'Thunderstorms');
  assert.deepEqual(contextFromWeather(snapshot(18,100)).weatherTags,['Mild']);
});
test('place names and weather shapes are cleaned before they are trusted',async()=>{
  assert(!validLocation({name:'Lon\u202edon',latitude:51,longitude:0}));
  assert(!validLocation({name:'London',country:{x:1},latitude:51,longitude:0}));
  const results=await searchLocations('London',async()=>({ok:true,json:async()=>({results:[
    {name:' London ',country:'United Kingdom',admin1:'England',latitude:51.5,longitude:-0.12,timezone:'Europe/London'}]})}));
  assert.deepEqual(results,[{name:'London',country:'United Kingdom',admin1:'England',
    latitude:51.5,longitude:-0.12,timezone:'Europe/London'}]);
  const junk=contextFromWeather({current:{temperature_2m:20,weather_code:'rain',
    precipitation:'9',time:'not-a-date'}});
  assert.deepEqual(junk.weatherTags,['Warm'],'string precipitation invents no rain');
  assert.equal(junk.dayKey,'');
  await assert.rejects(fetchWeather(defaultLocation,
    async()=>({ok:true,json:async()=>({current:{temperature_2m:12,time:'2026-01-01T00:00'}})})),
    'a missing weather code is malformed data, not clear skies');
});

test('a snapshot from before midnight at the place is not today weather',()=>{
  // Fetched 23:30 on New Year's Eve in London, read at 01:30 on
  // New Year's Day: inside the three-hour age cap, but its daily
  // low/high and day key belong to yesterday.
  const snap={current:{temperature_2m:5,weather_code:0,time:'2026-12-31T23:30'},
    timezone:'Europe/London',fetchedAt:Date.parse('2026-12-31T23:30:00Z')};
  assert(weatherIsFresh(snap,Date.parse('2026-12-31T23:45:00Z')));
  assert(!weatherIsFresh(snap,Date.parse('2027-01-01T01:30:00Z')));
  // The place's date decides, not the device's: the same instant
  // is still New Year's Eve in New York.
  const ny={...snap,current:{...snap.current,time:'2026-12-31T18:30'},
    timezone:'America/New_York',fetchedAt:Date.parse('2026-12-31T23:30:00Z')};
  assert(weatherIsFresh(ny,Date.parse('2027-01-01T01:30:00Z')));
});
