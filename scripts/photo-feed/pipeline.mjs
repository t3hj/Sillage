// Efficient legal bottle pipeline: one gate every source passes through.
// Sources (Commons/Openverse/OBF/brand-permission/UGC/affiliate) emit
// candidates; nothing publishes without licence + exact match + human QA.
export const ALLOWED_LICENCES = new Set(['CC0','PD','CC BY 2.0','CC BY 3.0','CC BY 4.0','CC BY-SA 3.0','CC BY-SA 4.0','BRAND-PERMISSION','UGC-CC-BY-4.0','AFFILIATE-FEED']);
const norm = s => String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const CONC = [['extrait','extrait'],['parfum','parfum'],['eau de parfum','edp'],['edp','edp'],['eau de toilette','edt'],['edt','edt'],['eau de cologne','edc'],['edc','edc'],['elixir','elixir'],['intense','intense'],['absolu','absolu']];
export const concentrationOf = s => { const t=' '+norm(s)+' '; for (const [k,v] of CONC) if (t.includes(' '+k+' ')) return v; return ''; };
export function licenceGate(c={}) {
  const licence = String(c.licence||'').trim().toUpperCase().replace(/\s+/g,' ');
  const reasons=[];
  if (!ALLOWED_LICENCES.has(licence)) reasons.push('licence-not-allowed:'+(licence||'missing'));
  if (/NC|ND/.test(licence)) reasons.push('licence-nc-nd');
  if (!c.sourceUrl) reasons.push('missing-source-url');
  if (!c.credit) reasons.push('missing-credit');
  if (c.aiGenerated) reasons.push('ai-bottle-banned');
  if (/gift set|refill|deodorant|body lotion|shower gel|mini set/i.test(c.title||'')) reasons.push('not-a-bottle-product');
  return {ok:reasons.length===0, licence, reasons};
}
export function exactMatch(candidate={}, scent={}) {
  const reasons=[];
  if (norm(candidate.brand)!==norm(scent.brand)) reasons.push('brand-mismatch');
  const name=norm(scent.name), title=norm(candidate.title||candidate.name);
  if (!title.includes(name)) reasons.push('name-not-in-title');
  const want=concentrationOf(scent.concentration||scent.name), got=concentrationOf(candidate.title||candidate.concentration);
  if (want && got && want!==got) reasons.push(`concentration-mismatch:${got}!=${want}`);
  if (want && !got) reasons.push('concentration-unconfirmed');
  return {ok:reasons.length===0, reasons, want, got};
}
export function evaluateCandidate(candidate, scent) {
  const licence=licenceGate(candidate), match=exactMatch(candidate,scent);
  const reasons=[...licence.reasons,...match.reasons];
  return {scentId:scent.id, source:candidate.source||'unknown', status:reasons.length?'rejected':'pending-visual-qa', reasons, candidate};
}
// QA queue: dedupe by scent+sourceUrl, keep first, sort by brand gap priority.
export function buildQaQueue(evaluated=[], gapByBrand={}) {
  const seen=new Set(), queue=[];
  for (const e of evaluated) {
    if (e.status!=='pending-visual-qa') continue;
    const key=e.scentId+'|'+(e.candidate.sourceUrl||'');
    if (seen.has(key)) continue; seen.add(key); queue.push(e);
  }
  return queue.sort((a,b)=>(gapByBrand[b.candidate.brand]||0)-(gapByBrand[a.candidate.brand]||0));
}
export function qaDecision(entry, {reviewer, exactVariantConfirmed, decision}={}) {
  if (!reviewer) throw new Error('reviewer required (maker is not QA)');
  if (decision==='approve' && exactVariantConfirmed!==true) throw new Error('exact variant must be confirmed');
  if (!['approve','reject'].includes(decision)) throw new Error('decision approve|reject');
  return {...entry, status:decision==='approve'?'approved':'rejected', reviewer, exactVariantConfirmed:!!exactVariantConfirmed};
}
// Brand permission tracker + follow-ups (14d, one follow-up only).
export function followupsDue(tracker=[], today=new Date()) {
  const day=864e5, t=new Date(today).setHours(0,0,0,0);
  return tracker.filter(r=>r.status==='sent' && !r.followupSentAt && r.sentAt && t-new Date(r.sentAt).setHours(0,0,0,0)>=14*day)
    .map(r=>({...r, due:'followup'}));
}
export function trackerSummary(tracker=[]) {
  const by={}; for (const r of tracker) by[r.status]=(by[r.status]||0)+1;
  return {total:tracker.length, byStatus:by, gapCovered:tracker.filter(r=>r.status==='granted').reduce((n,r)=>n+(r.gap||0),0)};
}
if (import.meta.url===`file://${process.argv[1]}`) {
  const fs=await import('node:fs');
  const tracker=JSON.parse(fs.readFileSync(new URL('./brand-permissions.json',import.meta.url),'utf8'));
  console.log(JSON.stringify({summary:trackerSummary(tracker), followupsDue:followupsDue(tracker).map(r=>r.brand)},null,2));
}
