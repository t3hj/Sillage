export const defaultLocation={name:'London',country:'United Kingdom',admin1:'England',latitude:51.5074,longitude:-0.1278,timezone:'Europe/London'};
const cleanPlaceText=value=>typeof value==='string'&&value.trim().length>0&&value.length<100
  &&!/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(value);
export function validLocation(value) {
  return !!value && cleanPlaceText(value.name)
    && ['country','admin1','timezone'].every(field=>value[field]===undefined
      ||value[field]===''||cleanPlaceText(value[field]))
    && Number.isFinite(value.latitude)&&Math.abs(value.latitude)<=90
    && Number.isFinite(value.longitude)&&Math.abs(value.longitude)<=180;
}
export function temperatureBand(celsius) {
  if(!Number.isFinite(celsius)) throw Error('Temperature unavailable');
  return celsius<10?'Cold':celsius<15?'Cool':celsius<20?'Mild':celsius<25?'Warm':'Hot';
}
// WMO codes are a fixed set, not ranges: gaps read as unknown.
const WMO={drizzle:[51,53,55,56,57],rain:[61,63,65,66,67],snow:[71,73,75,77],
  showers:[80,81,82],snowShowers:[85,86],thunder:[95,96,99]};
export function conditionLabel(code) {
  if(code===0)return 'Clear';
  if(code===1||code===2||code===3)return ['','Mostly clear','Partly cloudy','Overcast'][code];
  if([45,48].includes(code))return 'Foggy';
  if(WMO.drizzle.includes(code))return 'Drizzle';
  if(WMO.rain.includes(code))return 'Rain';
  if(WMO.snow.includes(code))return 'Snow';
  if(WMO.showers.includes(code))return 'Rain showers';
  if(WMO.snowShowers.includes(code))return 'Snow showers';
  if(WMO.thunder.includes(code))return 'Thunderstorms';
  return 'Current conditions';
}
export function contextFromWeather(snapshot) {
  const current=snapshot?.current;
  if(!current||typeof current!=='object')throw Error('Current weather unavailable');
  const weather=temperatureBand(current.temperature_2m);
  const code=Number.isInteger(current.weather_code)?current.weather_code:-1;
  const tags=[weather];
  const snowing=WMO.snow.includes(code)||WMO.snowShowers.includes(code);
  if(WMO.drizzle.includes(code)||WMO.rain.includes(code)||WMO.showers.includes(code)
    ||WMO.thunder.includes(code)
    ||(Number.isFinite(current.precipitation)&&current.precipitation>0.05&&!snowing))tags.push('Rainy');
  // No Humid/Dry tags: 8 and 5 of 2,097 profiles carry them, so they
  // matched almost nothing. Rainy (530) stays.
  const dayKey=/^\d{4}-\d{2}-\d{2}/.test(String(current.time||''))
    ?String(current.time).slice(0,10):'';
  return {weather,weatherTags:tags,temperature:current.temperature_2m,dayKey};
}
export function weatherIsFresh(snapshot,now=Date.now()) {
  if(!snapshot||!Number.isFinite(snapshot.fetchedAt)
    ||now-snapshot.fetchedAt<0||now-snapshot.fetchedAt>=3*60*60*1000)return false;
  // A snapshot from before midnight at the place carries yesterday's
  // daily low/high and day key, however young it is in hours.
  const day=String(snapshot.current?.time||'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!snapshot.timezone)return true;
  try{return new Intl.DateTimeFormat('en-CA',{timeZone:snapshot.timezone,
    year:'numeric',month:'2-digit',day:'2-digit'}).format(now)===day;}
  catch{return true;}
}
async function fetchJSON(url,fetcher=fetch) {
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
  try {const response=await fetcher(url,{signal:controller.signal});if(!response.ok)throw Error('Weather service unavailable');return await response.json();}
  finally {clearTimeout(timeout);}
}
export async function fetchWeather(location,fetcher=fetch) {
  if(!validLocation(location))throw Error('Choose a city first');
  const round=value=>Math.round(value*1000)/1000;
  const params=new URLSearchParams({latitude:String(round(location.latitude)),longitude:String(round(location.longitude)),current:'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code',daily:'temperature_2m_max,temperature_2m_min',timezone:'auto',forecast_days:'1'});
  const data=await fetchJSON('https://api.open-meteo.com/v1/forecast?'+params,fetcher);
  if(!data.current||!Number.isFinite(data.current.temperature_2m)
    ||!Number.isInteger(data.current.weather_code)
    ||typeof data.current.time!=='string')throw Error('Current weather unavailable');
  return {current:data.current,daily:data.daily||{},timezone:data.timezone||location.timezone||'UTC',fetchedAt:Date.now()};
}
export async function searchLocations(query,fetcher=fetch) {
  const name=String(query).trim().slice(0,100);if(name.length<2)return [];
  const data=await fetchJSON('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name,count:'5',language:'en',format:'json'}),fetcher);
  const text=value=>typeof value==='string'?value.trim().slice(0,99):'';
  return (Array.isArray(data.results)?data.results:[]).filter(validLocation)
    .map(({name,country,admin1,latitude,longitude,timezone})=>({
      name:text(name),country:text(country),admin1:text(admin1),
      latitude,longitude,timezone:text(timezone)||'UTC'}));
}
