import test from 'node:test';
import assert from 'node:assert/strict';
import {rotationProfiles,wardrobeRotation} from '../dist/wardrobe.mjs';
import {rankFragrances} from '../dist/engine.mjs';

const now=new Date('2026-12-13T12:00:00');
const record=(over={})=>({id:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',productType:'fragrance',...over});
const entry=(over={})=>({id:Math.random().toString(36).slice(2),recordId:'a',catalogueId:'cat-a',name:'Alpha',brand:'Brand',when:'2026-12-13T09:00:00',occasion:'Work',weather:'Cold',note:'',...over});
const profile=(over={})=>({id:'cat-a',name:'Alpha',brand:'Brand',family:'Woody',topNotes:[],middleNotes:[],baseNotes:[],
  weather:['Cold'],occasions:['Work'],seasons:['Winter'],sillage:'Moderate',intensity:'Moderate',...over});

test('empty or malformed input is zeroed and never throws',()=>{
  for(const [records,journal] of [[null,null],[undefined,undefined],['bad',{entries:'bad',ratings:[]}]]){
    assert.deepEqual(rotationProfiles(records,journal,{now}),{});
    const r=wardrobeRotation(records,journal,{now});
    assert.equal(r.bottles,0);assert.deepEqual(r.dueNext,[]);
    assert.deepEqual(r.overplayed,[]);assert.deepEqual(r.complimentLeaders,[]);
    assert.equal(r.coverage,null);
  }
});

test('rotation profiles count recency, compliments and occasion history',()=>{
  const journal={ratings:{a:5},entries:[
    entry({compliments:2}),
    entry({when:'2026-12-11T09:00:00',compliments:1}),
    entry({when:'2026-11-20T09:00:00',occasion:'Date Night'}),
    entry({when:'2026-10-01T09:00:00',compliments:'many'}),
  ]};
  const p=rotationProfiles([record()],journal,{now,occasion:'Work'})['cat-a'];
  assert.equal(p.rating,5);assert.equal(p.wornToday,true);assert.equal(p.daysSince,0);
  assert.equal(p.wears,4);assert.equal(p.wearsLast7,2);assert.equal(p.wearsLast30,3);
  // Averages cover only wears that recorded compliments.
  assert.equal(p.compliments,3);assert.equal(p.wearsWithComplimentData,2);
  assert.equal(p.complimentPerWear,1.5);
  assert.equal(p.occasionWears,3);assert.equal(p.occasionCompliments,3);
});

test('demo records and demo journal entries never count',()=>{
  const records=[record(),record({id:'demo-cat-b',catalogueId:'cat-b',name:'Demo',demo:true})];
  const journal={ratings:{'demo-cat-b':5},entries:[
    entry({recordId:'demo-cat-b',catalogueId:'cat-b',name:'Demo',compliments:9}),
    entry({when:'2026-12-12T09:00:00'}),
  ]};
  const profiles=rotationProfiles(records,journal,{now});
  assert.deepEqual(Object.keys(profiles),['cat-a']);
  const r=wardrobeRotation(records,journal,{now,profiles:[profile(),profile({id:'cat-b'})]});
  assert.equal(r.bottles,1);
  assert.equal(r.coverage.shelf,1,'coverage counts owned profiles only');
});

test('due next favours rated, long-unworn bottles and skips worn today',()=>{
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'}),
    record({id:'c',catalogueId:'cat-c',name:'Gamma'}),record({id:'d',catalogueId:'cat-d',name:'Delta'})];
  const journal={ratings:{a:5,b:4,c:5,d:5},entries:[
    entry({when:'2026-10-13T09:00:00'}),                       // Alpha: 61 days, 5 stars
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-11-01T09:00:00'}),
    entry({recordId:'d',catalogueId:'cat-d',name:'Delta'}),    // worn today
  ]};
  const r=wardrobeRotation(records,journal,{now});
  assert.deepEqual(r.dueNext.map(x=>x.name),['Gamma','Alpha','Beta']);
  assert.match(r.dueNext[0].reason,/never worn/);
  assert.match(r.dueNext[1].reason,/61 days/);
});

test('overplayed and compliment leaders need repeated evidence',()=>{
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'})];
  const journal={ratings:{},entries:[
    entry(),entry({when:'2026-12-12T09:00:00',compliments:2}),
    entry({when:'2026-12-10T09:00:00',compliments:2}),
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-12-09T09:00:00',compliments:5}),
  ]};
  const r=wardrobeRotation(records,journal,{now});
  assert.deepEqual(r.overplayed.map(x=>x.name),['Alpha']);
  // Beta's single complimented wear is an anecdote, not a leader.
  assert.deepEqual(r.complimentLeaders.map(x=>x.name),['Alpha']);
  assert.equal(r.complimentLeaders[0].complimentPerWear,2);
  assert.equal(r.wornLast30,2);
});

test('coverage names occasions and seasons the shelf cannot answer',()=>{
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'})];
  const profiles=[profile(),profile({id:'cat-b',occasions:['Casual','Date'],seasons:['Winter','Autumn']})];
  const r=wardrobeRotation(records,{entries:[],ratings:{}},{now,profiles});
  assert.equal(r.coverage.shelf,2);
  assert.ok(r.coverage.uncoveredOccasions.includes('Gym'));
  assert.ok(!r.coverage.uncoveredOccasions.includes('Date Night'),'Date counts as Date Night');
  assert.deepEqual(r.coverage.thinSeasons,['Spring','Summer']);
});

test('compliments and occasion history order suitable picks, never rescue an unsuitable one',()=>{
  const a=profile(),b=profile({id:'cat-b',name:'Beta'});
  const heavy=profile({id:'cat-c',name:'Gamma',weather:['Hot'],occasions:['Gym'],sillage:'Very Strong'});
  const personal={
    'cat-a':{rating:3,daysSince:2,wearsWithComplimentData:3,complimentPerWear:2,occasionWears:4,occasionCompliments:6},
    'cat-b':{rating:3,daysSince:2},
    'cat-c':{rating:5,daysSince:null,wearsWithComplimentData:5,complimentPerWear:3,occasionWears:9},
  };
  const ranked=rankFragrances([b,a,heavy],{weather:'Cold',occasion:'Work',personal});
  assert.equal(ranked[0].f.id,'cat-a');
  assert.ok(ranked[0].personalReasons.some(r=>/compliment/i.test(r)));
  assert.ok(ranked[0].personalReasons.some(r=>/complimented when you wore it for work/i.test(r)));
  assert.equal(ranked.at(-1).f.id,'cat-c','a compliment magnet still loses when it does not suit the day');
});

test('an overplayed bottle rests behind an equally suitable one',()=>{
  const a=profile(),b=profile({id:'cat-b',name:'Beta'});
  const personal={'cat-a':{rating:5,daysSince:1,wearsLast7:4},'cat-b':{rating:5,daysSince:1,wearsLast7:0}};
  const ranked=rankFragrances([a,b],{weather:'Cold',occasion:'Work',personal});
  assert.equal(ranked[0].f.id,'cat-b');
  assert.ok(ranked[1].personalReasons.some(r=>/this week/i.test(r)));
});

test('deterministic and non-mutating',()=>{
  const records=[record()],journal={ratings:{a:4},entries:[entry({compliments:1})]};
  const snapshot=JSON.stringify({records,journal});
  assert.deepEqual(wardrobeRotation(records,journal,{now}),wardrobeRotation(records,journal,{now}));
  assert.equal(JSON.stringify({records,journal}),snapshot);
});
