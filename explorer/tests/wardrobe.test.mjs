import test from 'node:test';
import assert from 'node:assert/strict';
import {rotationProfiles,shelfBalance,wardrobeRotation,journalHeadline} from '../dist/wardrobe.mjs';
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


test('shelf balance is zeroed for empty, malformed and single-bottle shelves',()=>{
  for(const [records,journal,profiles] of [[null,null,null],[undefined,undefined,'bad'],
      [[record()],{entries:[],ratings:{}},[profile()]]]){
    const b=shelfBalance(records,journal,{now,profiles});
    assert.equal(b.hasData,false);
    assert.deepEqual(b.workhorses,[]);assert.deepEqual(b.soleCover,[]);
    assert.deepEqual(b.closeNeighbours,[]);assert.equal(b.topFamily,null);
  }
});

test('shelf balance names workhorses, sole cover and a dominant family',()=>{
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'}),
    record({id:'c',catalogueId:'cat-c',name:'Gamma'}),record({id:'d',catalogueId:'cat-d',name:'Delta'})];
  const profiles=[
    profile({occasions:['Work','Casual','Date Night','Formal','Evening','Home'],
      seasons:['Spring','Summer','Autumn','Winter'],
      topNotes:['Bergamot'],middleNotes:['Iris'],baseNotes:['Musk']}),
    profile({id:'cat-b',occasions:['Work','Casual'],seasons:['Winter'],
      topNotes:['Bergamot'],middleNotes:['Iris'],baseNotes:['Musk','Cedarwood']}),
    profile({id:'cat-c',occasions:['Work','Gym'],seasons:['Summer'],
      topNotes:['Lemon'],middleNotes:['Mint'],baseNotes:['Vetiver']}),
    profile({id:'cat-d',occasions:['Casual'],seasons:['Autumn'],
      topNotes:['Apple'],middleNotes:['Rose'],baseNotes:['Amber']}),
  ];
  const journal={ratings:{a:5},entries:[entry(),entry({when:'2026-12-10T09:00:00'})]};
  const b=shelfBalance(records,journal,{now,profiles});
  assert.equal(b.hasData,true);assert.equal(b.shelf,4);assert.equal(b.unlinked,0);
  assert.equal(b.workhorses[0].name,'Alpha');
  assert.match(b.workhorses[0].reason,/Listed for 6 of 10 occasions and 4 of 4 seasons · worn 2 times/);
  // Only Gamma is listed for the gym; only Alpha for formal and evenings.
  assert.deepEqual(b.soleCover.filter(x=>x.kind==='occasion').map(x=>[x.label,x.name]),
    [['Date Night','Alpha'],['Formal','Alpha'],['Gym','Gamma'],['Home','Alpha'],['Evening','Alpha']]);
  // Alpha and Beta share three of four listed notes in one family.
  assert.equal(b.closeNeighbours.length,1);
  assert.deepEqual([b.closeNeighbours[0].a.name,b.closeNeighbours[0].b.name],['Alpha','Beta']);
  assert.equal(b.closeNeighbours[0].sharedCount,3);
  assert.equal(b.closeNeighbours[0].overlap,0.75);
  assert.equal(b.topFamily.label,'Woody');assert.equal(b.topFamily.count,4);
});

test('close neighbours need a deep note overlap, not a passing resemblance',()=>{
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'})];
  const profiles=[
    profile({topNotes:['Bergamot','Lemon'],middleNotes:['Iris','Rose'],baseNotes:['Musk','Amber']}),
    // Two shared notes of ten, same family: normal, not neighbours.
    profile({id:'cat-b',topNotes:['Bergamot','Apple'],middleNotes:['Jasmine','Peony'],
      baseNotes:['Musk','Vanilla','Tonka','Sandalwood']}),
  ];
  const b=shelfBalance(records,{entries:[],ratings:{}},{now,profiles});
  assert.deepEqual(b.closeNeighbours,[]);
});

test('shelf balance ignores demo and unowned profiles and counts duplicates once',()=>{
  const records=[record(),record({id:'a2',name:'Alpha again'}),
    record({id:'demo-cat-b',catalogueId:'cat-b',name:'Demo',demo:true})];
  const profiles=[profile(),profile(),
    profile({id:'cat-b',occasions:['Gym'],seasons:['Summer']}),
    profile({id:'cat-z',name:'Not owned',occasions:['Gym'],seasons:['Summer']})];
  const b=shelfBalance(records,{entries:[],ratings:{}},{now,profiles});
  assert.equal(b.shelf,1,'one owned profile, however many records or copies');
  assert.equal(b.hasData,false);
});

test('shelf balance is deterministic and non-mutating',()=>{
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'})];
  const profiles=[profile({occasions:['Work','Casual','Formal','Evening']}),
    profile({id:'cat-b',occasions:['Gym'],seasons:['Summer']})];
  const journal={ratings:{},entries:[entry()]};
  const snapshot=JSON.stringify({records,journal,profiles});
  assert.deepEqual(shelfBalance(records,journal,{now,profiles}),
    shelfBalance(records,journal,{now,profiles}));
  assert.equal(JSON.stringify({records,journal,profiles}),snapshot);
});

test('a wear dated after today is not rotation evidence yet',()=>{
  const journal={ratings:{a:5},entries:[
    entry({when:'2026-12-10T09:00:00',compliments:1}),
    entry({when:'2027-01-15T09:00:00',compliments:9}),
  ]};
  const rows=rotationProfiles([record()],journal,{now});
  assert.equal(rows['cat-a'].wears,1);
  assert.equal(rows['cat-a'].wearsLast7,1);
  assert.equal(rows['cat-a'].compliments,1);
  assert.equal(rows['cat-a'].daysSince,3);
});

test('headline bottle counts count bottles, not distinct scents',()=>{
  // Two sizes of Alpha plus one unlinked bottle: three bottles, one worn.
  const records=[record(),record({id:'a2'}),record({id:'u',catalogueId:null,name:'Unlinked'})];
  const journal={ratings:{},entries:[entry({recordId:'a2'})]};
  const r=wardrobeRotation(records,journal,{now,profiles:[profile()]});
  assert.equal(r.bottles,3);
  assert.equal(r.wornLast30,1);
  const balance=shelfBalance(records,journal,{now,profiles:[profile()]});
  assert.equal(balance.bottles,3);
  assert.equal(balance.unlinked,1);
});

test('worn-in-30 headline survives delete and re-add of the bottle',()=>{
  // The wear sits on the deleted record; the re-added bottle is the
  // same scent, so rotation counts the wear and the headline must too.
  const journal={ratings:{},entries:[entry({recordId:'gone'})]};
  const r=wardrobeRotation([record({id:'readded'})],journal,{now});
  assert.equal(r.bottles,1);
  assert.equal(r.wornLast30,1);
});

test('shelf balance family lean counts bottles and never crowns a tie',()=>{
  const fam=(id,family)=>profile({id,name:id,family,occasions:['Work'],seasons:['Spring'],
    topNotes:['Bergamot'],middleNotes:[],baseNotes:[]});
  const profiles=[fam('cat-a','Woody'),fam('cat-b','Woody'),fam('cat-c','Citrus'),fam('cat-d','Citrus')];
  // Three bottles of one woody scent: four woody bottles of six, a
  // real lean that counting distinct scents (2 of 4) would miss.
  const records=[record(),record({id:'a2'}),record({id:'a3'}),
    record({id:'b',catalogueId:'cat-b',name:'cat-b'}),
    record({id:'c',catalogueId:'cat-c',name:'cat-c'}),
    record({id:'d',catalogueId:'cat-d',name:'cat-d'})];
  const b=shelfBalance(records,{entries:[],ratings:{}},{now,profiles});
  assert.equal(b.linkedBottles,6);
  assert.equal(b.topFamily.label,'Woody');
  assert.equal(b.topFamily.count,4);
  assert.equal(b.topFamily.share,0.67);
  // Three woody bottles against three citrus is a split, not a lean.
  const tied=shelfBalance([records[0],records[1],records[3],records[4],records[5],
      record({id:'c2',catalogueId:'cat-c',name:'cat-c'})],
    {entries:[],ratings:{}},{now,profiles});
  assert.equal(tied.topFamily,null);
});

test('rotation share counts owned wears only, and compliments are capped',()=>{
  // Six wears of Alpha spread over the month, plus twenty wears of a
  // bottle since deleted: Alpha is all of the owned rotation, so it
  // is overplayed, and a five-figure compliment count is not data.
  const entries=[8,9,10,11,12,13].map(days=>entry({
    when:new Date(now.getTime()-days*86400000).toISOString(),compliments:100000}));
  for(let i=0;i<20;i++)entries.push(entry({recordId:'gone',name:'Gone',
    when:new Date(now.getTime()-i*3600000).toISOString()}));
  const r=wardrobeRotation([record()],{entries,ratings:{}},{now,profiles:[profile()]});
  assert.equal(r.overplayed.length,1);
  assert.equal(r.overplayed[0].shareLast30,1);
  assert.equal(r.complimentLeaders.length,0,'impossible compliment counts do not lead');
});

test('wears survive deleting and re-adding the same scent',()=>{
  // The journal entry names the deleted bottle record; the re-added
  // bottle is a new record for the same catalogue scent. Rotation
  // once read only recordId, so the scent came back "never worn yet"
  // while insights counted the wear.
  const records=[record({id:'readded'})];
  const journal={ratings:{},entries:[
    entry({recordId:'deleted',when:'2026-12-12T09:00:00',compliments:1}),
    entry({recordId:'gone',catalogueId:'cat-gone',name:'Gone',when:'2026-12-12T09:00:00'}),
  ]};
  const p=rotationProfiles(records,journal,{now})['cat-a'];
  assert.equal(p.wears,1);
  assert.equal(p.daysSince,1);
  assert.equal(p.compliments,1);
  const r=wardrobeRotation(records,journal,{now});
  assert.deepEqual(r.dueNext,[],'worn yesterday is not due next');
});

test('journal headline counts real wears and inherited ratings',()=>{
  const records=[record({id:'readded'}),record({id:'b',catalogueId:'cat-b',name:'Beta'})];
  const journal={ratings:{'cat-a':5},entries:[
    entry({recordId:'gone'}),                                   // deleted bottle, same scent
    entry({recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2027-02-01T09:00:00'}), // future
    entry({recordId:'demo-x',catalogueId:'cat-x',name:'Demo'}), // demo
  ]};
  assert.deepEqual(journalHeadline(records,journal,{now}),
    {wears:1,bottles:2,bottlesWorn:1,notWorn:1,rated45:1});
});

test('rotation merges bottles filed under old and current ids',()=>{
  const now=new Date('2026-12-31T12:00:00');
  const records=[
    {id:'r1',catalogueId:'old-a',name:'A',brand:'B',productType:'fragrance'},
    {id:'r2',catalogueId:'a',name:'A',brand:'B',productType:'fragrance'}];
  const journal={ratings:{},entries:[
    {id:'1',recordId:'gone',catalogueId:'old-a',name:'A',brand:'B',when:'2026-12-20T10:00:00'},
    {id:'2',recordId:'r2',catalogueId:'a',name:'A',brand:'B',when:'2026-12-21T10:00:00'}]};
  const catalogue=[{id:'a',aliases:['old-a']}];
  const profiles=rotationProfiles(records,journal,{now,catalogue});
  assert.deepEqual(Object.keys(profiles),['a']);
  assert.equal(profiles.a.wears,2);
  const headline=journalHeadline(records,journal,{now,catalogue});
  assert.equal(headline.bottles,2);
  assert.equal(headline.bottlesWorn,1);
});

test('rotation rating is the first valid call, not the maximum across ids',()=>{
  const now=new Date('2026-12-31T20:00:00');
  const records=[{id:'r1',catalogueId:'old-a',name:'A',brand:'B',productType:'fragrance',variantStatus:'confirmed',concentration:'Eau de Parfum'}];
  const journal={ratings:{r1:1,a:5,'old-a':5},entries:[
    {id:'e1',recordId:'r1',catalogueId:'old-a',when:'2026-12-31T09:00:00',occasion:'work',compliments:2}]};
  const catalogue=[{id:'a',aliases:['old-a']}];
  const p=rotationProfiles(records,journal,{now,occasion:'Work',catalogue}).a;
  assert.equal(p.rating,1,'a stale 5 under another id does not hide the 1-star call');
  assert.equal(p.occasionWears,1,'occasion case does not split the tally');
  assert.equal(p.occasionCompliments,2);
});

test('a current id wins over another profile alias in rotation',()=>{
  const records=[record({id:'r1',catalogueId:'x',name:'X'}),record({id:'r2',catalogueId:'y',name:'Y'})];
  const catalogue=[profile({id:'x'}),profile({id:'y',aliases:['x']})];
  const r=wardrobeRotation(records,{entries:[],ratings:{}},{now,catalogue});
  assert.deepEqual(r.dueNext.map(row=>row.catalogueId).sort(),['x','y']);
});

test('coverage admits the bottles it cannot judge',()=>{
  // A manual bottle with no catalogue link has no wearing guidance,
  // so "nothing for gym" overstates what the linked shelf proves.
  const records=[record(),record({id:'manual',catalogueId:null,name:'Manual'})];
  const r=wardrobeRotation(records,{entries:[],ratings:{}},{now,profiles:[profile()]});
  assert.equal(r.coverage.shelf,1);
  assert.equal(r.coverage.unlinked,1);
  const linked=wardrobeRotation([record()],{entries:[],ratings:{}},{now,profiles:[profile()]});
  assert.equal(linked.coverage.unlinked,0);
});

test('recency counts calendar days, not the clock time a wear was logged',()=>{
  // Worn late on 11 Dec, viewed early on 1 Jan: 21 calendar days,
  // however few hours separate the two timestamps.
  const early=new Date('2027-01-01T01:00:00');
  const journal={ratings:{a:5},entries:[entry({when:'2026-12-11T23:00:00'})]};
  assert.equal(rotationProfiles([record()],journal,{now:early})['cat-a'].daysSince,21);
  assert.equal(wardrobeRotation([record()],journal,{now:early}).dueNext.length,1);
  // Six calendar days ago is inside the last week at any hour;
  // seven calendar days ago is outside it at any hour.
  const evening=new Date('2027-01-01T20:00:00');
  const week={ratings:{},entries:[
    entry({when:'2026-12-26T09:00:00'}),
    entry({when:'2026-12-25T23:00:00'}),
  ]};
  assert.equal(rotationProfiles([record()],week,{now:evening})['cat-a'].wearsLast7,1);
  // Twenty-nine calendar days is inside the last 30; thirty is not,
  // and the headline bottle count agrees with the profile count.
  const month={ratings:{},entries:[
    entry({when:'2026-12-03T09:00:00'}),
    entry({id:'old',recordId:'b',catalogueId:'cat-b',name:'Beta',when:'2026-12-02T23:00:00'}),
  ]};
  const records=[record(),record({id:'b',catalogueId:'cat-b',name:'Beta'})];
  const profiles=rotationProfiles(records,month,{now:evening});
  assert.equal(profiles['cat-a'].wearsLast30,1);
  assert.equal(profiles['cat-b'].wearsLast30,0);
  assert.equal(profiles['cat-b'].daysSince,30);
  assert.equal(wardrobeRotation(records,month,{now:evening}).wornLast30,1);
});
