// Scent calendar: a month of the wear journal at a glance. Pure and
// computed on device from logged wears only — a blank day means nothing
// was recorded, never that nothing was worn. Loaded lazily by the
// journal view so the first-render payload does not carry it.
import {localDay,isRealDateTime} from './journal.mjs';
import {isDemoId} from './demo-wardrobe.mjs';

const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const text=x=>typeof x==='string'?x.trim():'';
const pad=n=>String(n).padStart(2,'0');
const monthKey=(year,month)=>`${year}-${pad(month+1)}`;

function realEntries(journal,today){
  return (Array.isArray(journal?.entries)?journal.entries:[])
    .filter(e=>e&&typeof e==='object'&&!isDemoId(e.recordId)
      &&text(e.name)&&isRealDateTime(e.when)&&localDay(e.when)<=today)
    .map(e=>({...e,name:text(e.name),brand:text(e.brand),day:localDay(e.when)}))
    .sort((a,b)=>Date.parse(a.when)-Date.parse(b.when));
}

export function scentCalendar(journal,{year,month,now=new Date(),selected=null,catalogue=[]}={}){
  const today=localDay(now);
  // A year outside the catalogue era is a broken state, not a month
  // to render: Date maps small years onto the 1900s, so -5 once
  // labelled itself January 6.
  const viewYear=Number.isInteger(year)&&year>=1900&&year<=2100?year:now.getFullYear();
  const viewMonth=Number.isInteger(month)&&month>=0&&month<=11?month:now.getMonth();
  const key=monthKey(viewYear,viewMonth);
  const daysInMonth=new Date(viewYear,viewMonth+1,0).getDate();
  const entries=realEntries(journal,today);
  const inMonth=entries.filter(e=>e.day.startsWith(key));
  const byDay=new Map();
  for(const e of inMonth){
    if(!byDay.has(e.day))byDay.set(e.day,[]);
    byDay.get(e.day).push(e);
  }
  // Monday-first grid; leading blanks keep the 1st under its weekday.
  const lead=(new Date(viewYear,viewMonth,1).getDay()+6)%7;
  const cells=[];
  for(let i=0;i<lead;i++)cells.push(null);
  for(let day=1;day<=daysInMonth;day++){
    const date=`${key}-${pad(day)}`;
    cells.push({date,day,wears:byDay.get(date)||[],
      isToday:date===today,isFuture:date>today});
  }
  while(cells.length%7)cells.push(null);
  const weeks=[];
  for(let i=0;i<cells.length;i+=7)weeks.push(cells.slice(i,i+7));

  const elapsedDays=key<today.slice(0,7)?daysInMonth
    :key===today.slice(0,7)?now.getDate():0;
  const wornDays=[...byDay.keys()].filter(d=>d<=today).sort();
  // A run that crosses the month boundary is still one run: judge it
  // on every logged day, and report the longest run touching this
  // month rather than chopping it at the 1st.
  const allWornDays=[...new Set(entries.map(e=>e.day))].sort();
  let longestRun=0,run=0,previous=null,runTouchesMonth=false;
  for(const day of allWornDays){
    const serial=Date.parse(`${day}T12:00:00Z`)/86400000;
    if(previous===null||serial-previous!==1){run=0;runTouchesMonth=false;}
    run+=1;
    if(day.startsWith(key))runTouchesMonth=true;
    if(runTouchesMonth)longestRun=Math.max(longestRun,run);
    previous=serial;
  }
  // A current id wins over another profile's alias claiming it.
  const canonical=new Map();
  const profiles=(Array.isArray(catalogue)?catalogue:[]).filter(profile=>profile?.id);
  for(const profile of profiles)
    for(const alias of Array.isArray(profile.aliases)?profile.aliases:[])
      if(alias)canonical.set(alias,profile.id);
  for(const profile of profiles)canonical.set(profile.id,profile.id);
  const counts=new Map();
  for(const e of inMonth){
    // One scent, one row: wears on a deleted bottle, its re-added
    // replacement, or filed under an old id are the same scent. An
    // unlinked manual scent has no catalogue id, so brand and name
    // are its identity — the record id changes on re-adding.
    const id=(e.catalogueId&&canonical.get(e.catalogueId))||e.catalogueId
      ||`${e.brand.toLowerCase()}|${e.name.toLowerCase()}`;
    const cur=counts.get(id)||{name:e.name,brand:e.brand,count:0};
    cur.count+=1;counts.set(id,cur);
  }
  const ranked=[...counts.values()]
    .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  const mostWorn=ranked.length&&ranked[0].count>1
    ?ranked.filter(r=>r.count===ranked[0].count):[];
  const earliest=entries.length?entries[0].day.slice(0,7):key;
  const selectedDate=typeof selected==='string'
      &&new RegExp(`^${key}-\\d{2}$`).test(selected)
      &&selected<=today
      &&Number(selected.slice(8))>=1&&Number(selected.slice(8))<=daysInMonth
    ?selected
    :key===today.slice(0,7)?today:(wornDays.at(-1)||`${key}-01`);
  return {
    year:viewYear,month:viewMonth,key,daysInMonth,elapsedDays,weeks,
    label:new Date(viewYear,viewMonth,1)
      .toLocaleDateString('en-GB',{month:'long',year:'numeric'}),
    isCurrentMonth:key===today.slice(0,7),
    canPrev:key>earliest,canNext:key<today.slice(0,7),
    selected:selectedDate,
    selectedWears:byDay.get(selectedDate)||[],
    summary:{wears:inMonth.length,daysWithScent:wornDays.length,
      scents:counts.size,mostWorn,longestRun},
  };
}

const wearMeta=e=>{
  const parts=[];
  // The same caps the journal form and insights use: a junk figure
  // from an imported backup must not print as fact here either.
  if(Number.isInteger(e.compliments)&&e.compliments>0&&e.compliments<=999)
    parts.push(`${e.compliments} compliment${e.compliments===1?'':'s'}`);
  if(Number.isInteger(e.sprays)&&e.sprays>0&&e.sprays<=999)
    parts.push(`${e.sprays} spray${e.sprays===1?'':'s'}`);
  if(typeof e.longevityHours==='number'&&Number.isFinite(e.longevityHours)
      &&e.longevityHours>0&&e.longevityHours<=48)
    parts.push(`lasted ~${e.longevityHours}h`);
  return parts.join(' · ');
};

export function scentCalendarHtml(journal,options={}){
  const cal=scentCalendar(journal,options);
  const {summary}=cal;
  const dayLabel=date=>new Date(`${date}T12:00:00`)
    .toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const cell=c=>{
    if(!c)return '<span class="cal-blank" aria-hidden="true"></span>';
    const names=c.wears.map(e=>e.name);
    const spoken=c.isFuture?`${dayLabel(c.date)}, still to come`
      :names.length?`${dayLabel(c.date)}, ${names.length} ${names.length===1?'wear':'wears'}: ${names.join(', ')}`
      :`${dayLabel(c.date)}, no wear logged`;
    return `<button type="button" class="cal-day${c.wears.length?' worn':''}${c.isToday?' today':''}${c.date===cal.selected?' selected':''}" data-cal-day="${c.date}" aria-pressed="${c.date===cal.selected}" aria-label="${esc(spoken)}"${c.isFuture?' disabled':''}><span class="cal-num">${c.day}</span>${names.slice(0,2).map(n=>`<span class="cal-name">${esc(n)}</span>`).join('')}${names.length>2?`<span class="cal-more">+${names.length-2} more</span>`:''}${names.length?`<span class="cal-dots" aria-hidden="true">${'<i></i>'.repeat(Math.min(3,names.length))}</span>`:''}</button>`;
  };
  const most=summary.mostWorn.length
    ?` · most worn: ${summary.mostWorn.slice(0,2).map(m=>esc(m.name)).join(' & ')}${summary.mostWorn.length>2?` +${summary.mostWorn.length-2} tied`:''} (${summary.mostWorn[0].count}×)`:'';
  const detail=cal.selected>localDay(options.now||new Date())
    ?`<p class="insights-sub">${esc(dayLabel(cal.selected))} is still to come.</p>`
    :cal.selectedWears.length
    ?`<ul class="insights-gems">${cal.selectedWears.map(e=>`<li><span><b>${esc(e.name)}</b>${e.brand?` <span class="insights-muted">${esc(e.brand)}</span>`:''}<br><span class="insights-muted">${esc([e.occasion,e.weather&&e.weather!=='Not recorded'?e.weather:'',wearMeta(e)].filter(Boolean).join(' · '))}</span></span></li>`).join('')}</ul><button type="button" class="text-button" data-cal-filter="${cal.selected}">Show in journal list ↓</button>`
    :`<p class="insights-sub">No wear logged on ${esc(dayLabel(cal.selected))}.</p>`;
  const summaryLine=cal.elapsedDays===0
    ?'This month is still to come.'
    :`${summary.daysWithScent} of ${cal.elapsedDays} ${cal.elapsedDays===1?'day':'days'} with a scent logged · ${summary.wears} ${summary.wears===1?'wear':'wears'} · ${summary.scents} ${summary.scents===1?'scent':'scents'}${summary.longestRun>1?` · longest run ${summary.longestRun} days`:''}${most}`;
  return `<section class="insights scent-calendar" aria-labelledby="scent-calendar-title">
    <div class="insights-head"><div><p class="eyebrow">SCENT CALENDAR</p><h2 id="scent-calendar-title">Your month in scent.</h2></div>
    <div class="cal-nav"><button type="button" class="button outline small" data-cal-nav="-1" aria-label="Previous month"${cal.canPrev?'':' disabled'}>←</button><span class="cal-month" role="status" tabindex="-1">${esc(cal.label)}</span><button type="button" class="button outline small" data-cal-nav="1" aria-label="Next month"${cal.canNext?'':' disabled'}>→</button>${cal.isCurrentMonth?'':'<button type="button" class="button outline small cal-today" data-cal-nav="0">This month</button>'}</div></div>
    <p class="taste-basis" role="status">${summaryLine}</p>
    <div class="cal-weekdays" aria-hidden="true">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<span>${d}</span>`).join('')}</div>
    <div class="cal-grid" role="group" aria-label="${esc(cal.label)} wears">${cal.weeks.flat().map(cell).join('')}</div>
    <div class="cal-detail"><h3>${esc(dayLabel(cal.selected))}</h3>${detail}</div>
    <p class="data-note">Only wears you logged, worked out on this device. A blank day means nothing was recorded — not that you wore nothing.</p>
  </section>`;
}
