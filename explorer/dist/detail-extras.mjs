// Profile-detail helpers, loaded on first profile view so they stay
// off the critical path (see the performance budget test).
import { noteKey } from './engine.mjs';
import { isRealDateTime } from './journal.mjs';
const text=x=>typeof x==='string'?x.trim():'';
// How to actually wear a suggested pair. Layering advice elsewhere is
// generic ("spray the deeper scent first"); this names the order, a
// starting spray count and the caution for this specific pair, from the
// strength tags and base-note depth each profile already carries. It is
// a starting point for a skin test, not a promise the pair will work:
// one spray each, different areas first, is the safe first wear.
const LAYER_STRENGTH={Light:1,Moderate:2,Strong:3,'Very Strong':4};
const baseNotesOf=f=>(Array.isArray(f?.baseNotes)?f.baseNotes:[])
  .filter(note=>typeof note==='string'&&note.trim());
const layerDepth=f=>(LAYER_STRENGTH[f?.intensity]||0)*2
  +(LAYER_STRENGTH[f?.sillage]||0)+(LAYER_STRENGTH[f?.longevity]||0)
  +Math.min(3,baseNotesOf(f).length);
export function layeringPlan(a,b){
  // A nameless profile has no plan to print: "2 sprays of undefined".
  if(!a||!b||a.id===b.id||!text(a.name)||!text(b.name))return null;
  const first=layerDepth(a)>=layerDepth(b)?a:b;
  const second=first===a?b:a;
  const strengthOf=f=>Math.max(LAYER_STRENGTH[f.intensity]||0,LAYER_STRENGTH[f.sillage]||0);
  const bothStrong=strengthOf(a)>=3&&strengthOf(b)>=3;
  const secondLight=strengthOf(second)<=2;
  const firstSprays=1;
  // A light top layer over a deep base can take a second spray; two
  // strong scents start at one each so neither drowns the other.
  const secondSprays=!bothStrong&&secondLight&&layerDepth(first)-layerDepth(second)>=4?2:1;
  const sharedBase=[...new Map(baseNotesOf(a)
    .filter(note=>baseNotesOf(b).some(other=>noteKey(other)===noteKey(note)))
    .map(note=>[noteKey(note),note])).values()];
  const caution=bothStrong
    ?'Both wear strong — start on different areas (chest and neck) so they meet in the air, not at full strength.'
    :'Test on one wrist first and give it an hour before a full wear.';
  return {firstId:first.id,secondId:second.id,firstSprays,secondSprays,
    anchorNotes:sharedBase.slice(0,2),caution,
    text:`Try ${firstSprays} spray of ${first.name} first, let it settle, then ${secondSprays} spray${secondSprays===1?'':'s'} of ${second.name} over it.`};
}

// Your own evidence for one scent, from your journal alone. Community
// longevity votes average strangers on other skin; this is what the
// scent did on you, with the sample size always attached so one wear
// never reads as a settled verdict. Null when you have not worn it.
export function personalWearSummary(journal,options={}) {
  const {catalogueId='',aliases=[],recordId='',now=new Date()}=
    options&&typeof options==='object'?options:{};
  const ids=new Set([catalogueId,...(Array.isArray(aliases)?aliases:[])].filter(Boolean));
  if(!ids.size&&!recordId)return null;
  // Future-dated and impossible-dated wears are not evidence yet
  // (see journal.mjs); later today still counts, for clock skew.
  const endOfToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  const entries=(Array.isArray(journal?.entries)?journal.entries:[])
    .filter(e=>e&&typeof e==='object'&&!String(e.recordId||'').startsWith('demo-')
      &&isRealDateTime(e.when)&&Date.parse(e.when)<endOfToday
      &&((recordId&&e.recordId===recordId)||ids.has(e.catalogueId)));
  if(!entries.length)return null;
  // Zero compliments counts; zero sprays or hours does not (see insights).
  const mean=(field,floor=0)=>{
    const usable=field==='longevityHours'
      ?v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=48
      :v=>Number.isInteger(v)&&v>=0&&v<=999&&v>floor;
    const values=entries.map(e=>e[field]).filter(usable);
    if(!values.length)return null;
    const mean=values.reduce((a,b)=>a+b,0)/values.length;
    // A positive average never rounds to 0: a four-minute wear is
    // not "still noticeable after about 0 hours".
    return {average:mean>0?Math.max(0.1,Math.round(mean*10)/10):0,
      wearsWithData:values.length};
  };
  const occasions=new Map();
  for(const e of entries){const label=text(e.occasion);if(label){const row=occasions.get(label.toLowerCase())||{label,count:0};row.count+=1;occasions.set(label.toLowerCase(),row);}}
  return {
    wears:entries.length,
    lastWornAt:Math.max(...entries.map(e=>Date.parse(e.when))),
    longevityHours:mean('longevityHours'),
    complimentsPerWear:mean('compliments',-1),
    sprays:mean('sprays'),
    topOccasion:[...occasions.values()]
      .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label))[0]||null,
  };
}

export function personalWearLine(personal) {
  if (!personal) return '';
  const hours = personal.longevityHours
    ? ` · still noticeable after about ${personal.longevityHours.average} hour${personal.longevityHours.average === 1 ? '' : 's'} on average (${personal.longevityHours.wearsWithData} check-in${personal.longevityHours.wearsWithData === 1 ? '' : 's'})` : '';
  const compliments = personal.complimentsPerWear
    ? ` · ${personal.complimentsPerWear.average} compliment${personal.complimentsPerWear.average === 1 ? '' : 's'} per wear` : '';
  return `<p class="layering-note">On you: worn ${personal.wears} ${personal.wears === 1 ? 'time' : 'times'}${hours}${compliments}. The catalogue longevity tag is a general guide — your journal is the evidence for your skin.</p>`;
}
