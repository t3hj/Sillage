import test from 'node:test';
import assert from 'node:assert/strict';
import {wearInsights} from '../dist/insights.mjs';
import {personalWearSummary,layeringPlan} from '../dist/detail-extras.mjs';

const now=new Date('2026-12-13T12:00:00');
const entry=(over={})=>({id:Math.random().toString(36).slice(2),recordId:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',when:'2026-12-13T09:00:00',occasion:'Work',weather:'Cold',note:'',...over});

test('empty or malformed input is zeroed and never throws',()=>{
  for(const [journal,records] of [[null,null],[undefined,undefined],[{},[]],[{entries:'bad',ratings:[]},'bad']]){
    const r=wearInsights(journal,records,{now});
    assert.equal(r.totalWears,0);assert.equal(r.wearsInWindow,0);
    assert.equal(r.daysWithScent,0);assert.equal(r.distinctScents,0);
    assert.equal(r.currentStreakDays,0);assert.equal(r.lastWearAt,null);
    assert.deepEqual(r.mostWorn,[]);assert.deepEqual(r.byOccasion,[]);
    assert.equal(r.compliments,null);assert.equal(r.sprays,null);
    assert.deepEqual(r.neverWorn,{count:0,names:[]});
  }
});

test('period figures cover the window; all time covers everything',()=>{
  const journal={entries:[
    entry(),
    entry({when:'2026-12-01T09:00:00'}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-10-01T09:00:00'}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-01-01T09:00:00'}),
    entry({when:'not-a-date'}),
  ],ratings:{}};
  const month=wearInsights(journal,[],{now,windowDays:30});
  assert.equal(month.totalWears,4);
  assert.equal(month.wearsInWindow,2);
  assert.equal(month.daysWithScent,2);
  assert.equal(month.distinctScents,1);
  const quarter=wearInsights(journal,[],{now,windowDays:90});
  assert.equal(quarter.wearsInWindow,3);
  const all=wearInsights(journal,[],{now,windowDays:null});
  assert.equal(all.wearsInWindow,4);
  assert.equal(all.distinctScents,2);
  assert.equal(all.lastWearAt,Date.parse('2026-12-13T09:00:00'));
});

test('most worn ordering uses count, then recency, then name',()=>{
  const journal={entries:[
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-12-10T09:00:00'}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-12-11T09:00:00'}),
    entry({when:'2026-12-12T09:00:00'}),
    entry({}),
    entry({recordId:'c',catalogueId:'cat-c',name:'Gamma',when:'2026-12-13T10:00:00'}),
  ],ratings:{}};
  const r=wearInsights(journal,[],{now,windowDays:null});
  assert.deepEqual(r.mostWorn.map(x=>[x.name,x.count]),[['Alpha',2],['Beta',2],['Gamma',1]]);
});

test('streak counts consecutive days ending today or yesterday',()=>{
  const wears=dates=>({entries:dates.map(when=>entry({when})),ratings:{}});
  assert.equal(wearInsights(wears(['2026-12-13T09:00:00','2026-12-12T09:00:00','2026-12-11T09:00:00']),[],{now}).currentStreakDays,3);
  assert.equal(wearInsights(wears(['2026-12-13T09:00:00','2026-12-11T09:00:00']),[],{now}).currentStreakDays,1);
  assert.equal(wearInsights(wears(['2026-12-12T09:00:00','2026-12-11T09:00:00']),[],{now}).currentStreakDays,2);
  assert.equal(wearInsights(wears(['2026-12-10T09:00:00']),[],{now}).currentStreakDays,0);
  // Two wears on one day still count as one streak day.
  assert.equal(wearInsights(wears(['2026-12-13T08:00:00','2026-12-13T20:00:00','2026-12-12T09:00:00']),[],{now}).currentStreakDays,2);
});

test('occasion and weather tallies skip blanks and unrecorded weather',()=>{
  const journal={entries:[
    entry({occasion:'Work',weather:'Cold'}),
    entry({occasion:'Work',weather:'Not recorded',when:'2026-12-12T09:00:00'}),
    entry({occasion:' Evening ',weather:'',when:'2026-12-11T09:00:00'}),
    entry({occasion:'',weather:'Cold',when:'2026-12-10T09:00:00'}),
  ],ratings:{}};
  const r=wearInsights(journal,[],{now});
  assert.deepEqual(r.byOccasion,[{label:'Work',count:2},{label:'Evening',count:1}]);
  assert.deepEqual(r.byWeather,[{label:'Cold',count:2}]);
});

test('compliments and sprays average only over wears that recorded them',()=>{
  const journal={entries:[
    entry({compliments:2,sprays:4}),
    entry({when:'2026-12-12T09:00:00'}),
    entry({compliments:4,sprays:6,when:'2026-12-11T09:00:00'}),
    entry({compliments:'many',sprays:-1,when:'2026-12-10T09:00:00'}),
  ],ratings:{}};
  const r=wearInsights(journal,[],{now});
  assert.deepEqual(r.compliments,{total:6,wearsWithData:2,perWear:3});
  assert.deepEqual(r.sprays,{total:10,wearsWithData:2,perWear:5});
  const none=wearInsights({entries:[entry()],ratings:{}},[],{now});
  assert.equal(none.compliments,null);assert.equal(none.sprays,null);
});

test('neglected favourites need a 4+ rating and 30+ unworn days',()=>{
  const records=[
    {id:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',productType:'fragrance'},
    {id:'b',catalogueId:'cat-b',name:'Beta',brand:'Brand',productType:'fragrance'},
    {id:'c',catalogueId:'cat-c',name:'Gamma',brand:'Brand',productType:'fragrance'},
    {id:'d',catalogueId:'cat-d',name:'Delta',brand:'Brand',productType:'fragrance'},
    {id:'e',catalogueId:'cat-e',name:'Epsilon',brand:'Brand',productType:'body_spray'},
  ];
  const journal={entries:[
    entry({when:'2026-10-01T09:00:00'}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-12-12T09:00:00'}),
  ],ratings:{a:5,b:5,c:4,d:3,e:5}};
  const r=wearInsights(journal,records,{now});
  assert.deepEqual(r.neglectedFavourites.map(x=>x.name),['Alpha','Gamma']);
  assert.equal(r.neglectedFavourites[0].daysSince,73);
  assert.equal(r.neglectedFavourites[1].daysSince,null);
});

test('a junk rating on the bottle does not hide the profile rating',()=>{
  const records=[{id:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',productType:'fragrance'}];
  const r=wearInsights({entries:[],ratings:{a:9,'cat-a':5}},records,{now});
  assert.deepEqual(r.neglectedFavourites.map(x=>x.name),['Alpha']);
});

test('never worn lists owned fragrances only',()=>{
  const records=[
    {id:'a',catalogueId:'cat-a',name:'Alpha',productType:'fragrance'},
    {id:'c',catalogueId:'cat-c',name:'Gamma',productType:'fragrance'},
    {id:'d',catalogueId:'cat-d',name:'Delta',productType:'aftershave'},
    {id:'e',name:'Epsilon'},
  ];
  const journal={entries:[entry()],ratings:{}};
  const r=wearInsights(journal,records,{now});
  assert.deepEqual(r.neverWorn,{count:2,names:['Gamma','Epsilon']});
});

test('deterministic and non-mutating',()=>{
  const journal={entries:[entry({compliments:1})],ratings:{a:5}};
  const records=[{id:'a',name:'Alpha',productType:'fragrance'}];
  const snapshot=JSON.stringify({journal,records});
  assert.deepEqual(wearInsights(journal,records,{now}),wearInsights(journal,records,{now}));
  assert.equal(JSON.stringify({journal,records}),snapshot);
});

test('personal wear summary reports your evidence with its sample size',()=>{
  const journal={entries:[
    entry({longevityHours:6,compliments:2,sprays:3}),
    entry({when:'2026-12-10T09:00:00',longevityHours:8,compliments:0,sprays:5,occasion:'Evening'}),
    entry({when:'2026-12-01T09:00:00'}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',longevityHours:12}),
  ],ratings:{}};
  const r=personalWearSummary(journal,{catalogueId:'cat-a'});
  assert.equal(r.wears,3);
  assert.deepEqual(r.longevityHours,{average:7,wearsWithData:2});
  assert.deepEqual(r.complimentsPerWear,{average:1,wearsWithData:2});
  assert.equal(r.topOccasion.label,'Work');
  assert.equal(r.lastWornAt,Date.parse('2026-12-13T09:00:00'));
  // Aliases and the owned record id both find the same wears.
  assert.equal(personalWearSummary(journal,{aliases:['cat-a']}).wears,3);
  assert.equal(personalWearSummary(journal,{recordId:'a'}).wears,3);
  assert.equal(personalWearSummary(journal,{catalogueId:'cat-z'}),null);
  assert.equal(personalWearSummary(null,{catalogueId:'cat-a'}),null);
  assert.equal(personalWearSummary(journal,{}),null);
});

test('a wear dated after today counts nowhere yet',()=>{
  const journal={ratings:{a:5},entries:[
    entry({when:'2026-12-13T09:00:00',compliments:1}),
    entry({when:'2027-01-15T09:00:00',compliments:9}),
  ]};
  const out=wearInsights(journal,[{id:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',productType:'fragrance'}],{now,windowDays:30});
  assert.equal(out.totalWears,1);
  assert.equal(out.wearsInWindow,1);
  assert.equal(out.mostWorn[0].count,1);
  assert.equal(out.compliments.total,1);
  assert.ok(out.lastWearAt<now.getTime()+86400000);
});

test('a wear dated on a day that does not exist counts nowhere',()=>{
  // Date.parse rolls 31 February over to 3 March; the phantom wear must
  // not move two days and inflate the statistics there.
  const journal={ratings:{},entries:[
    entry({when:'2026-02-31T09:00:00',compliments:9}),
    entry({when:'2026-12-13T09:00:00',compliments:1}),
  ]};
  const r=wearInsights(journal,[{id:'a',name:'Alpha',productType:'fragrance'}],{now});
  assert.equal(r.totalWears,1);
  assert.equal(r.compliments.total,1);
  assert.equal(personalWearSummary(journal,{catalogueId:'cat-a',now}).wears,1);
  const future={ratings:{},entries:[entry({when:'2027-01-15T09:00:00'})]};
  assert.equal(personalWearSummary(future,{catalogueId:'cat-a',now}),null);
});

test('zero sprays or hours is not recorded, zero compliments is',()=>{
  const journal={ratings:{},entries:[
    entry({compliments:0,sprays:0,longevityHours:0}),
    entry({when:'2026-12-12T09:00:00',compliments:2,sprays:4,longevityHours:8}),
  ]};
  const r=wearInsights(journal,[],{now});
  assert.deepEqual([r.compliments.perWear,r.compliments.wearsWithData],[1,2]);
  assert.deepEqual([r.sprays.perWear,r.sprays.wearsWithData],[4,1]);
  assert.deepEqual([r.longevity.perWear,r.longevity.wearsWithData],[8,1]);
  const p=personalWearSummary(journal,{catalogueId:'cat-a',now});
  assert.deepEqual(p.sprays,{average:4,wearsWithData:1});
  assert.deepEqual(p.complimentsPerWear,{average:1,wearsWithData:2});
});

test('one scent logged two ways is one scent, and impossible counts average nowhere', () => {
  const result = wearInsights({ ratings: {}, entries: [
    { recordId: 'r1', catalogueId: 'x', name: 'Alpha', brand: 'Brand', when: '2026-12-30T10:00:00', compliments: 1.5, sprays: 2.5, longevityHours: 100 },
    { recordId: 'r2', catalogueId: null, name: 'Alpha', brand: 'Brand', when: '2026-12-29T10:00:00' },
  ] }, [{ id: 'r2', catalogueId: 'x', name: 'Alpha', brand: 'Brand', productType: 'fragrance' }],
  { now: new Date('2026-12-31T12:00:00'), windowDays: null });
  assert.equal(result.distinctScents, 1);
  assert.equal(result.mostWorn[0].count, 2);
  assert.equal(result.compliments, null);
  assert.equal(result.sprays, null);
  assert.equal(result.longevity, null);
});

test('personal wear summary ignores impossible check-in values', () => {
  const out = personalWearSummary({ entries: [
    entry({ compliments: 1.5, sprays: 2.5, longevityHours: 100 }),
  ] }, { catalogueId: 'cat-a', now });
  assert.equal(out.complimentsPerWear, null);
  assert.equal(out.sprays, null);
  assert.equal(out.longevityHours, null);
});

test('an invalid insights window falls back to thirty days', () => {
  for (const windowDays of [-5, 0, NaN, '30', 1.5]) {
    assert.equal(wearInsights({ entries: [], ratings: {} }, [], { now, windowDays }).windowDays, 30);
  }
  assert.equal(wearInsights({ entries: [], ratings: {} }, [], { now, windowDays: null }).windowDays, null);
});

test('demo bottles, old ids and occasion case do not split insights', () => {
  const now = new Date('2026-12-31T12:00:00');
  const journal = {
    ratings: { 'demo-a': 5 },
    entries: [
      { id: '1', recordId: 'gone', catalogueId: 'old-a', name: 'A', brand: 'B', when: '2026-12-20T10:00:00', occasion: 'Work', weather: 'Cool' },
      { id: '2', recordId: 'r-new', catalogueId: 'a', name: 'A', brand: 'B', when: '2026-12-21T10:00:00', occasion: 'work', weather: 'cool' },
      { id: '3', recordId: 'demo-a', catalogueId: 'a', name: 'A', brand: 'B', when: '2026-12-22T10:00:00', occasion: 'Work', weather: 'Cool' },
    ],
  };
  const records = [
    { id: 'demo-a', name: 'Demo', brand: 'B', catalogueId: 'demo-a', demo: true },
    { id: 'r-new', name: 'A', brand: 'B', catalogueId: 'a' },
  ];
  const ins = wearInsights(journal, records,
    { now, windowDays: null, catalogue: [{ id: 'a', aliases: ['old-a'] }] });
  assert.equal(ins.totalWears, 2);
  assert.equal(ins.distinctScents, 1);
  assert.equal(ins.mostWorn[0].count, 2);
  assert.equal(ins.byOccasion.length, 1);
  assert.equal(ins.byOccasion[0].count, 2);
  assert.equal(ins.byOccasion[0].label.toLowerCase(), 'work');
  assert.equal(ins.byWeather.length, 1);
  assert.equal(ins.byWeather[0].count, 2);
  assert.deepEqual(ins.neglectedFavourites, []);
  assert.equal(ins.neverWorn.count, 0);
});

test('personal wear evidence ignores demo wears and merges occasion case', () => {
  const now = new Date('2026-12-31T12:00:00');
  const summary = personalWearSummary({ entries: [
    { recordId: 'demo-a', catalogueId: 'a', when: '2026-12-01T10:00:00', occasion: 'Work' },
    { recordId: 'r1', catalogueId: 'a', when: '2026-12-02T10:00:00', occasion: 'work' },
    { recordId: 'r1', catalogueId: 'a', when: '2026-12-03T10:00:00', occasion: 'Work' },
  ] }, { catalogueId: 'a', now });
  assert.equal(summary.wears, 2);
  assert.deepEqual(summary.topOccasion, { label: 'work', count: 2 });
});

test('a current id wins over an alias and an old-id rating still counts', () => {
  const catalogue = [{ id: 'x', aliases: ['old-x'] }, { id: 'y', aliases: ['x'] }];
  const journal = { entries: [entry({ recordId: 'r-x', catalogueId: 'x', when: '2026-11-01T09:00:00' })], ratings: { 'old-x': 5 } };
  const records = [{ id: 'r-x', name: 'Alpha', brand: 'Brand', catalogueId: 'x' }];
  const r = wearInsights(journal, records, { now, catalogue });
  assert.equal(r.neglectedFavourites.length, 1);
  assert.equal(r.neglectedFavourites[0].rating, 5);
  assert.equal(r.neverWorn.count, 0);
});

test('detail helpers stand on junk note tiers and options',()=>{
  assert.equal(personalWearSummary({entries:[]},null),null);
  const plan=layeringPlan({id:'a',name:'A',baseNotes:'oud'},{id:'b',name:'B',baseNotes:['Oud']});
  assert.deepEqual(plan.anchorNotes,[]);
});

test('the period window and days-since count calendar days',()=>{
  // 29 calendar days ago is inside a 30-day window at any hour;
  // 30 calendar days ago is outside it and reads as 30 days since,
  // so the window and the neglected line never contradict.
  const evening=new Date('2027-01-01T20:00:00');
  const journal={entries:[
    entry({when:'2026-12-03T09:00:00'}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-12-02T23:00:00'}),
  ],ratings:{b:5}};
  const records=[{id:'b',catalogueId:'cat-b',name:'Beta',brand:'Brand',productType:'fragrance'}];
  const r=wearInsights(journal,records,{now:evening,windowDays:30});
  assert.equal(r.wearsInWindow,1);
  assert.deepEqual(r.neglectedFavourites.map(g=>[g.name,g.daysSince]),[['Beta',30]]);
  // Late yesterday is one day since early today, not zero.
  const early=new Date('2027-01-01T01:00:00');
  const recent={entries:[entry({when:'2026-12-31T23:00:00'})],ratings:{a:5}};
  const owned=[{id:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',productType:'fragrance'}];
  assert.equal(wearInsights(recent,owned,{now:early,windowDays:30}).wearsInWindow,1);
});

test('a layering plan never names a scent "undefined"', () => {
  assert.equal(layeringPlan({ id: 'a', name: 'A' }, { id: 'b' }), null);
  assert.equal(layeringPlan({ id: 'a' }, { id: 'b', name: 'B' }), null);
});

test('a minutes-long wear does not read as lasting about 0 hours', () => {
  const personal = personalWearSummary({ entries: [{
    id: 'e1', recordId: 'r1', catalogueId: 'x', name: 'X', brand: 'B',
    when: '2026-12-31T10:00:00', occasion: 'Work', weather: 'Cold', note: '',
    longevityHours: 0.04,
  }] }, { catalogueId: 'x', now: new Date(2027, 0, 1) });
  assert.ok(personal.longevityHours.average > 0);
});

test('a re-added manual scent is one most-worn row',()=>{
  const journal={ratings:{},entries:[
    entry({recordId:'old-bottle',catalogueId:null,when:'2026-12-11T09:00:00'}),
    entry({recordId:'new-bottle',catalogueId:null,name:'alpha',when:'2026-12-12T09:00:00'}),
  ]};
  const result=wearInsights(journal,[],{now});
  assert.equal(result.distinctScents,1);
  assert.equal(result.mostWorn.length,1);
  assert.equal(result.mostWorn[0].count,2);
});
