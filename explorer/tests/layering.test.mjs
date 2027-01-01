import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {layeringProfiles,notesOf} from '../dist/engine.mjs';
import {layeringPlan} from '../dist/detail-extras.mjs';
const load=(p)=>JSON.parse(readFileSync(new URL(`../dist/${p}`,import.meta.url)));
const core=load('catalogue.json');
const merged=[...core,...load('catalogue-extra.json'),...load('catalogue-scento.json')];
const byId=(id)=>merged.find(f=>f.id===id);
const norm=s=>String(s).toLowerCase();
const tierOf=(f,tier)=>f[tier==='top'?'topNotes':tier==='middle'?'middleNotes':'baseNotes']||[];

// Synthetic pair set: a target, an identical-pyramid clone, a genuine
// layering partner and a candidate that only shares a top note.
const target={id:'target',name:'Target',brand:'Test',family:'Woody',subfamily:'Woody',vibes:['Warm'],topNotes:['Bergamot'],middleNotes:['Lavender'],baseNotes:['Sandalwood','Cedar']};
const clone={id:'clone',name:'Clone',brand:'Test',family:'Woody',subfamily:'Woody',vibes:['Warm'],topNotes:['Bergamot'],middleNotes:['Lavender'],baseNotes:['Sandalwood','Cedar']};
const partner={id:'partner',name:'Partner',brand:'Test',family:'Citrus',subfamily:'Citrus',vibes:['Fresh'],topNotes:['Grapefruit','Mint'],middleNotes:['Iris'],baseNotes:['Sandalwood']};
const topOnly={id:'top-only',name:'Top Only',brand:'Test',family:'Citrus',subfamily:'Citrus',vibes:['Fresh'],topNotes:['Bergamot'],middleNotes:[],baseNotes:['Vetiver']};
const small=[target,clone,partner,topOnly];

test('layering is deterministic, ranked, and reasons name a real anchor and real new top notes',()=>{
  const bleu=byId('bleu-de-chanel-edp');
  const first=layeringProfiles(bleu,merged);
  const second=layeringProfiles(bleu,merged);
  assert.deepEqual(first,second);
  assert(first.length>0&&first.length<=6);
  assert(first.every(r=>r.profile&&r.profile.id!==bleu.id&&typeof r.score==='number'&&typeof r.owned==='boolean'&&(r.reason.startsWith('Anchored on ')||r.reason.startsWith('Linked by ')||r.reason.includes(' up top · brings '))));
  assert(first.every((r,i)=>i===0||first[i-1].score>=r.score));
  assert.equal(new Set(first.map(r=>r.profile.id)).size,first.length);
  for(const r of first){
    const [firstPart,bringPart]=r.reason.split(' · ');
    const brings=bringPart.slice('brings '.length).split(/, | and /);
    if(firstPart.startsWith('Anchored on ')||firstPart.startsWith('Linked by ')){
      const anchors=firstPart.replace(/^Anchored on |^Linked by /,'').replace(/ in the (dry-down|heart).*$/,'').split(/, | and /);
      // Every anchor note is genuinely shared in the base (or heart) tier.
      for(const n of anchors){
        const inBase=tierOf(bleu,'base').some(x=>norm(x)===norm(n))&&tierOf(r.profile,'base').some(x=>norm(x)===norm(n));
        const inMiddle=tierOf(bleu,'middle').some(x=>norm(x)===norm(n))&&tierOf(r.profile,'middle').some(x=>norm(x)===norm(n));
        assert(inBase||inMiddle,`${n} is not a shared anchor note for ${r.profile.id}`);
      }
      // The anchor really is a base note of both where one exists.
      assert(anchors.some(n=>tierOf(bleu,'base').some(x=>norm(x)===norm(n)))||anchors.some(n=>tierOf(bleu,'middle').some(x=>norm(x)===norm(n))));
    } else {
      // Fallback shape: the shared note is a genuine shared top note.
      const shared=firstPart.slice('Shares '.length,-' up top'.length).split(/, | and /);
      for(const n of shared){
        assert(tierOf(bleu,'top').some(x=>norm(x)===norm(n))&&tierOf(r.profile,'top').some(x=>norm(x)===norm(n)),`${n} is not a shared top note for ${r.profile.id}`);
      }
    }
    // Every "bring" note is one the target does not have at all.
    for(const n of brings){
      assert(!notesOf(bleu).some(x=>norm(x)===norm(n)),`${n} is already a note of Bleu de Chanel`);
      assert(notesOf(r.profile).some(x=>norm(x)===norm(n)),`${n} is not a note of ${r.profile.id}`);
    }
  }
  // The limit parameter is honoured.
  assert.equal(layeringProfiles(bleu,merged,{limit:3}).length,3);
  assert.equal(layeringProfiles(bleu,merged,{limit:1}).length,1);
});

test('a near-clone is never suggested, but a contrasting partner sharing a base note is',()=>{
  const results=layeringProfiles(target,small);
  const ids=results.map(r=>r.profile.id);
  assert(!ids.includes('clone'),'an identical pyramid adds nothing to layer with');
  assert(ids.includes('partner'));
  assert.equal(results[0].profile.id,'partner');
  assert(results[0].reason.includes('Sandalwood'));
  assert(results[0].reason.includes('Grapefruit'));
});

test('a candidate sharing only top notes, with no shared base or heart note, is excluded',()=>{
  const results=layeringProfiles(target,small);
  assert(!results.map(r=>r.profile.id).includes('top-only'));
});

test('owned bottles are flagged and float above equal non-owned matches',()=>{
  const aaa={id:'aaa-other',name:'Other',brand:'Test',family:'Citrus',subfamily:'Citrus',vibes:[],topNotes:['Grapefruit'],middleNotes:[],baseNotes:['Sandalwood']};
  const zzz={id:'zzz-owned',name:'Owned',brand:'Test',family:'Citrus',subfamily:'Citrus',vibes:[],topNotes:['Grapefruit'],middleNotes:[],baseNotes:['Sandalwood']};
  const pool=[target,aaa,zzz];
  const plain=layeringProfiles(target,pool);
  assert.equal(plain[0].profile.id,'aaa-other','without ownership the id tiebreak decides');
  assert.equal(plain[0].owned,false);
  const withOwned=layeringProfiles(target,pool,{ownedIds:new Set(['zzz-owned'])});
  assert.equal(withOwned[0].profile.id,'zzz-owned','the owned bottle floats up');
  assert.equal(withOwned[0].owned,true);
  assert.equal(withOwned[1].owned,false);
  // ownedIds also accepts an array.
  assert.equal(layeringProfiles(target,pool,{ownedIds:['zzz-owned']})[0].profile.id,'zzz-owned');
});

test('entries with empty or partial note pyramids do not crash or dominate',()=>{
  const noNotes={id:'no-notes',name:'No Notes',brand:'Test',family:'Woody',subfamily:'Woody',vibes:[],topNotes:[],middleNotes:[],baseNotes:[]};
  assert.deepEqual(layeringProfiles(noNotes,merged),[]);
  const topOnlyTarget={id:'top-only-target',name:'Top Only',brand:'Test',family:'Citrus',subfamily:'Citrus',vibes:['Fresh'],topNotes:['Bergamot'],middleNotes:[],baseNotes:[]};
  const topResults=layeringProfiles(topOnlyTarget,merged);
  assert(topResults.length>0);
  // Flat profile (notes in the heart tier only) still scores, bringing
  // heart notes the target does not have.
  const flat=byId('armani-emporio-armani-stronger-with-you-intensely');
  assert(flat.notesAreFlat);
  const flatResults=layeringProfiles(flat,merged);
  assert(flatResults.length>0);
  assert(flatResults.every(r=>r.reason.startsWith('Anchored on ')||r.reason.startsWith('Linked by ')||r.reason.includes(' up top · brings ')));
  // A profile that is not in the catalogue still scores against it.
  const outsider={id:'outsider',name:'Outsider',brand:'Test',family:'Amber',subfamily:'Amber Floral',vibes:['Sweet'],topNotes:['Saffron','Jasmine'],middleNotes:['Amberwood'],baseNotes:['Cedar']};
  assert(layeringProfiles(outsider,merged).length>0);
  assert.deepEqual(layeringProfiles(byId('mfk-baccarat-rouge-540'),[]),[]);
  assert.deepEqual(layeringProfiles(null,merged),[]);
});

test('entries with unique positioned notes link flat or fall back up top',()=>{
  // Aqva Pour Homme's dry-down Clary Sage sits in a flat profile's key
  // notes, so it now gets a real flat link instead of the fallback.
  const aqva=byId('bvlgari-aqva-pour-homme');
  const aqvaResults=layeringProfiles(aqva,merged);
  assert(aqvaResults.length>0&&aqvaResults.every(r=>r.anchorKind==='flat'));
  // A pyramid sharing nothing positioned or flat still falls back to a
  // shared opening note in the same family, and says so.
  const lonely={id:'lonely',name:'Lonely',brand:'Test',family:'Aromatic',
    topNotes:['Bergamot'],middleNotes:['Unobtainium'],baseNotes:['Unobtainium Base']};
  const kin={id:'kin',name:'Kin',brand:'Other',family:'Aromatic',
    topNotes:['Bergamot','Lemon'],middleNotes:['Iris'],baseNotes:['Musk']};
  const stranger={id:'stranger',name:'Stranger',brand:'Third',family:'Woody',
    topNotes:['Bergamot','Lemon'],middleNotes:['Iris'],baseNotes:['Musk']};
  const results=layeringProfiles(lonely,[lonely,kin,stranger]);
  assert.deepEqual(results.map(r=>r.profile.id),['kin']);
  assert.match(results[0].reason,/ up top · brings /);
});

test('every entry with a note pyramid gets layering suggestions, fast',()=>{
  // The shipped catalogue, not the 1,515-entry subset above: the
  // other 582 scents were never timed or checked for suggestions.
  const all=load('catalogue-all.json').fragrances;
  // Cold first view builds the note index; it is one-off work, so it
  // is measured on its own instead of being charged to whichever
  // scent happens to be first (that charge was the recurring
  // 300-500ms "slowest view" failure: the first entry, every time).
  // Caps are CPU time at the same 250ms: a single wall-clock sample
  // on a shared machine measures the neighbours, not this code
  // (warm views cost about 1ms of CPU; wall spikes of 60ms+ were
  // garbage collections and scheduling, not scoring).
  const cpuMs=since=>{const c=process.cpuUsage(since);return (c.user+c.system)/1000;};
  let mark=process.cpuUsage();
  layeringProfiles(all[0],all,{limit:12});
  const cold=cpuMs(mark);
  assert(cold<250,`cold first view (index build) took ${cold.toFixed(0)}ms CPU`);
  const t0=process.cpuUsage();
  let worst=0,worstId='';
  for(const f of all){
    mark=process.cpuUsage();
    const r=layeringProfiles(f,all,{limit:12});
    const d=cpuMs(mark);
    if(d>worst){worst=d;worstId=f.id;}
    if(notesOf(f).length){assert(r.length>0,`${f.id} has no layering suggestions`);assert(r.length<=12);}
    else assert.equal(r.length,0);
  }
  // The total is CPU too: left as wall clock, it failed at 13-15s
  // on a shared machine while the scoring itself used about 2.6s
  // of CPU — the neighbours again, not this code.
  const total=cpuMs(t0);
  assert(total<10000,`scoring all ${all.length} detail views took ${total.toFixed(0)}ms CPU`);
  assert(worst<250,`slowest single view ${worst.toFixed(1)}ms CPU for ${worstId}`);
});

test('layering plan names the deeper scent first with a starting spray count',()=>{
  const deep={id:'deep',name:'Deep',intensity:'Very Strong',sillage:'Strong',longevity:'Strong',topNotes:['Saffron'],middleNotes:['Rose'],baseNotes:['Oud','Amber','Musk']};
  const bright={id:'bright',name:'Bright',intensity:'Light',sillage:'Light',longevity:'Moderate',topNotes:['Bergamot'],middleNotes:['Neroli'],baseNotes:['Musk']};
  const plan=layeringPlan(bright,deep);
  assert.equal(plan.firstId,'deep');
  assert.equal(plan.secondId,'bright');
  assert.equal(plan.firstSprays,1);
  assert.equal(plan.secondSprays,2);
  assert.deepEqual(plan.anchorNotes,['Musk']);
  assert.match(plan.text,/1 spray of Deep first/);
  assert.match(plan.text,/2 sprays of Bright/);
  // Order does not depend on argument order.
  assert.equal(layeringPlan(deep,bright).firstId,'deep');
});

test('two strong scents start at one spray each with a placement caution',()=>{
  const a={id:'a',name:'A',intensity:'Strong',sillage:'Strong',longevity:'Strong',topNotes:[],middleNotes:[],baseNotes:['Vanilla']};
  const b={id:'b',name:'B',intensity:'Very Strong',sillage:'Strong',longevity:'Strong',topNotes:[],middleNotes:[],baseNotes:['Vanilla']};
  const plan=layeringPlan(a,b);
  assert.equal(plan.firstSprays,1);
  assert.equal(plan.secondSprays,1);
  assert.match(plan.caution,/different areas/);
  assert.equal(layeringPlan(a,a),null);
  assert.equal(layeringPlan(null,b),null);
});

test('heart-only links are named as heart links, never dry-down anchors', () => {
  const heartPartner = { id: 'heart-partner', name: 'Heart Partner', brand: 'Other', family: 'Citrus',
    subfamily: '', vibes: [], topNotes: ['Grapefruit'], middleNotes: ['Lavender'], baseNotes: ['Vetiver'] };
  const results = layeringProfiles(target, [target, heartPartner]);
  assert.equal(results.length, 1);
  assert.equal(results[0].anchorKind, 'heart');
  assert.match(results[0].reason, /^Linked by Lavender in the heart \(no shared dry-down note\)/);
  const baseResults = layeringProfiles(target, small);
  assert.equal(baseResults[0].anchorKind, 'base');
  assert.match(baseResults[0].reason, /in the dry-down · brings/);
});

test('flankers of the same scent are not layering partners or duplicate slots', () => {
  const sauvage = { id: 'sauvage', name: 'Sauvage', brand: 'Dior', family: 'Aromatic', subfamily: '',
    vibes: [], topNotes: ['Bergamot'], middleNotes: ['Lavender'], baseNotes: ['Ambroxan'] };
  const elixir = { id: 'sauvage-elixir', name: 'Sauvage Elixir', brand: 'Dior', family: 'Aromatic', subfamily: '',
    vibes: [], topNotes: ['Grapefruit'], middleNotes: ['Lavender'], baseNotes: ['Ambroxan'] };
  const other = { id: 'other', name: 'Other', brand: 'Brand', family: 'Citrus', subfamily: '',
    vibes: [], topNotes: ['Lemon'], middleNotes: ['Iris'], baseNotes: ['Ambroxan'] };
  const otherIntense = { ...other, id: 'other-intense', name: 'Other Intense' };
  const results = layeringProfiles(sauvage, [sauvage, elixir, other, otherIntense]);
  assert.deepEqual(results.map(r => r.profile.id), ['other']);
  const app = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /layeringProfiles\(f,catalogue,\{limit:12/, 'split happens after fetching enough for both shelves');
});

test('a very strong trail counts as strong even when intensity is light',()=>{
  const a={id:'a',name:'A',intensity:'Light',sillage:'Very Strong',longevity:'Very Strong',topNotes:[],middleNotes:[],baseNotes:['Musk','Amber','Wood']};
  const b={id:'b',name:'B',intensity:'Very Strong',sillage:'Light',longevity:'Light',topNotes:[],middleNotes:[],baseNotes:['Musk']};
  const plan=layeringPlan(a,b);
  assert.equal(plan.secondSprays,1);
  assert.match(plan.caution,/different areas/);
});

test('flat profiles link without claiming a heart or dry-down anchor', () => {
  const flat = { id: 'flat-one', name: 'Flat One', brand: 'Test', family: 'Woody',
    topNotes: [], middleNotes: ['Lavender', 'Vanilla'], baseNotes: [], notesAreFlat: true };
  const partner = { id: 'heart-partner-2', name: 'Heart Partner', brand: 'Other', family: 'Citrus',
    topNotes: ['Bergamot'], middleNotes: ['Lavender'], baseNotes: ['Musk'] };
  const results = layeringProfiles(flat, [flat, partner]);
  assert.equal(results.length, 1);
  assert.equal(results[0].anchorKind, 'flat');
  assert.match(results[0].reason, /^Linked by Lavender \(position not given in one profile\)/);
});

test('flat links count wherever the shared note sits in the other pyramid', () => {
  const flat = { id: 'flat-two', name: 'Flat Two', brand: 'Test', family: 'Woody',
    topNotes: [], middleNotes: ['Vanilla', 'Lavender'], baseNotes: [], notesAreFlat: true };
  const dryDown = { id: 'dry-partner', name: 'Dry Partner', brand: 'Other', family: 'Citrus',
    topNotes: ['Bergamot'], middleNotes: ['Iris'], baseNotes: ['Vanilla'] };
  const opening = { id: 'top-partner', name: 'Top Partner', brand: 'Third', family: 'Citrus',
    topNotes: ['Lavender', 'Lemon'], middleNotes: ['Iris'], baseNotes: ['Musk'] };
  const results = layeringProfiles(flat, [flat, dryDown, opening], { limit: 6 });
  assert.deepEqual(results.map(r => r.profile.id).sort(), ['dry-partner', 'top-partner']);
  assert(results.every(r => r.anchorKind === 'flat' && /position not given/.test(r.reason)));
  // And from the positioned side: a dry-down note links to the flat list.
  const back = layeringProfiles(dryDown, [flat, dryDown], { limit: 6 });
  assert.equal(back.length, 1);
  assert.equal(back[0].anchorKind, 'flat');
  assert.match(back[0].reason, /^Linked by Vanilla \(position not given in one profile\)/);
});

test('Oriental and Amber are not a layering contrast', () => {
  const target = { id: 'ori-layer', name: 'Ori', brand: 'A', family: 'Oriental',
    topNotes: ['Saffron'], middleNotes: ['Rose'], baseNotes: ['Amber'] };
  const amber = { id: 'amb-layer', name: 'Amb', brand: 'B', family: 'Amber',
    topNotes: ['Bergamot'], middleNotes: ['Iris'], baseNotes: ['Amber'] };
  const woody = { id: 'woo-layer', name: 'Woo', brand: 'C', family: 'Woody',
    topNotes: ['Bergamot'], middleNotes: ['Iris'], baseNotes: ['Amber'] };
  const results = layeringProfiles(target, [target, amber, woody]);
  assert.equal(results[0].profile.id, 'woo-layer');
  assert.equal(results[0].score - results[1].score, 4);
});

test('layering notices a profile added to the same catalogue array', () => {
  const target = { id: 'grow-target', name: 'Target', brand: 'A', family: 'Woody',
    topNotes: ['Bergamot'], middleNotes: ['Iris'], baseNotes: ['Cedar'] };
  const partner = { id: 'grow-partner', name: 'Partner', brand: 'B', family: 'Amber',
    topNotes: ['Apple'], middleNotes: ['Rose'], baseNotes: ['Cedar'] };
  const catalogue = [target];
  assert.deepEqual(layeringProfiles(target, catalogue), []);
  catalogue.push(partner);
  assert.deepEqual(layeringProfiles(target, catalogue).map(r => r.profile.id), ['grow-partner']);
});

test('search and detail indexes warm while idle, not on first use',()=>{
  const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  assert.match(app,/function warmDetailIndexes\(\)\{[\s\S]{0,400}requestIdleCallback\(warm/);
  assert.match(app,/searchCatalogue\(catalogue,\{\}\);similarProfiles\(catalogue\[0\],catalogue,1\);layeringProfiles\(catalogue\[0\],catalogue,\{limit:1\}\)/);
  assert.match(app,/prefetchCatalogueDetails\(\);\n  warmDetailIndexes\(\);/);
});
