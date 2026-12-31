import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {similarProfiles,notesOf,noteKey} from '../dist/engine.mjs';
const load=(p)=>JSON.parse(readFileSync(new URL(`../dist/${p}`,import.meta.url)));
const core=load('catalogue.json');
const merged=[...core,...load('catalogue-extra.json'),...load('catalogue-scento.json')];
const byId=(id)=>merged.find(f=>f.id===id);

test('computed similarity is deterministic and returns ranked results with reasons',()=>{
  const bleu=byId('bleu-de-chanel-edp');
  const first=similarProfiles(bleu,merged);
  const second=similarProfiles(bleu,merged);
  assert.deepEqual(first,second);
  assert(first.length>0&&first.length<=6);
  assert(first.every(r=>r.profile&&r.profile.id!==bleu.id&&typeof r.score==='number'&&r.reason.startsWith('Shares ')));
  assert(first.every((r,i)=>i===0||first[i-1].score>=r.score));
  assert.equal(new Set(first.map(r=>r.profile.id)).size,first.length);
  // Every reason names notes genuinely shared with the target.
  for(const r of first){
    const reasonNotes=r.reason.slice('Shares '.length).split(' · ')[0].split(/, | and /);
    for(const n of reasonNotes) assert(notesOf(bleu).some(x=>x.toLowerCase()===n.toLowerCase()),`${n} is not a note of ${bleu.id}`);
    assert(notesOf(r.profile).some(n=>reasonNotes.some(rn=>rn.toLowerCase()===n.toLowerCase())));
  }
  // The limit parameter is honoured.
  assert.equal(similarProfiles(bleu,merged,3).length,3);
  assert.equal(similarProfiles(bleu,merged,1).length,1);
});

test('previously hand-linked Acqua di Giò Profumo and Parfum still surface each other first',()=>{
  const profumo=byId('acqua-di-gio-profumo');
  const parfum=byId('armani-acqua-di-gio-parfum');
  const fromProfumo=similarProfiles(profumo,merged);
  const fromParfum=similarProfiles(parfum,merged);
  assert.equal(fromProfumo[0].profile.id,parfum.id);
  assert.equal(fromParfum[0].profile.id,profumo.id);
  assert(fromProfumo[0].reason.includes('Patchouli'));
});

test('Baccarat Rouge 540 computed similars are genuinely close note matches',()=>{
  const br540=byId('mfk-baccarat-rouge-540');
  const similar=similarProfiles(br540,merged);
  assert.equal(similar.length,6);
  for(const r of similar){
    const shared=notesOf(br540).filter(n=>notesOf(r.profile).some(m=>noteKey(m)===noteKey(n)));
    assert(shared.length>=2,`${r.profile.id} shares only ${shared.length} notes with BR540`);
  }
  // Known limit, documented rather than hidden: the old hand lists linked
  // BR540 to Grand Soir, Layton, La Vie Est Belle and Tobacco Vanille on
  // vibe, not notes. Grand Soir shares one note (Cedar) and ranks just
  // outside the top six; Tobacco Vanille shares none and cannot surface
  // under any note-first scoring. The computed list is closer note matches.
  const ranks=similarProfiles(br540,merged,50).map(r=>r.profile.id);
  assert(!ranks.includes('tf-tobacco-vanille'));
  assert(ranks.indexOf('mfk-grand-soir')===-1||ranks.indexOf('mfk-grand-soir')>5);
});

test('entries with empty or partial note pyramids do not crash or dominate',()=>{
  const noNotes={id:'no-notes',name:'No Notes',brand:'Test',family:'Woody',subfamily:'Woody',vibes:[],topNotes:[],middleNotes:[],baseNotes:[]};
  assert.deepEqual(similarProfiles(noNotes,merged),[]);
  const topOnly={id:'top-only',name:'Top Only',brand:'Test',family:'Citrus',subfamily:'Citrus',vibes:['Fresh'],topNotes:['Bergamot'],middleNotes:[],baseNotes:[]};
  const topResults=similarProfiles(topOnly,merged);
  assert(topResults.length>0);
  assert(topResults.every(r=>notesOf(r.profile).some(n=>n.toLowerCase()==='bergamot')));
  // Flat profile (notes in the heart tier only, order not supplied) still scores.
  const flat=byId('armani-emporio-armani-stronger-with-you-intensely');
  assert(flat.notesAreFlat);
  const flatResults=similarProfiles(flat,merged);
  assert(flatResults.length>0);
  assert(flatResults.every(r=>r.reason.startsWith('Shares ')));
  // A profile that is not in the catalogue still scores against it.
  const outsider={id:'outsider',name:'Outsider',brand:'Test',family:'Amber',subfamily:'Amber Floral',vibes:['Sweet'],topNotes:['Saffron','Jasmine'],middleNotes:['Amberwood'],baseNotes:['Cedar']};
  assert(similarProfiles(outsider,merged).length>0);
  assert.deepEqual(similarProfiles(byId('mfk-baccarat-rouge-540'),[]),[]);
});

test('every entry in the full catalogue gets similar scents, fast',()=>{
  const t0=performance.now();
  let worst=0,worstId='';
  for(const f of merged){
    const s=performance.now();
    const r=similarProfiles(f,merged);
    const d=performance.now()-s;
    if(d>worst){worst=d;worstId=f.id;}
    assert(r.length>0,`${f.id} has no computed similars`);
    assert(r.length<=6);
  }
  const total=performance.now()-t0;
  assert(total<10000,`scoring all ${merged.length} detail views took ${total.toFixed(0)}ms`);
  assert(worst<250,`slowest single view ${worst.toFixed(1)}ms for ${worstId}`);
});

test('Oriental and Amber count as one family, as everywhere else',()=>{
  const target={id:'ori',name:'Ori',brand:'A',family:'Oriental',subfamily:'Oriental',vibes:[],seasons:[],topNotes:['Saffron'],middleNotes:['Rose'],baseNotes:['Amber']};
  const amber={id:'amb',name:'Amb',brand:'B',family:'Amber',subfamily:'Amber',vibes:[],seasons:[],topNotes:['Saffron'],middleNotes:['Rose'],baseNotes:['Amber']};
  const woody={id:'woo',name:'Woo',brand:'C',family:'Woody',subfamily:'Woody',vibes:[],seasons:[],topNotes:['Saffron'],middleNotes:['Rose'],baseNotes:['Amber']};
  const [first,second]=similarProfiles(target,[target,woody,amber]);
  assert.equal(first.profile.id,'amb');
  assert.equal(first.familyMatch,true);
  assert.equal(first.subfamilyMatch,true);
  assert.match(first.reason,/both amber/);
  assert.doesNotMatch(first.reason,/oriental/i);
  assert.ok(first.score>second.score);
});
