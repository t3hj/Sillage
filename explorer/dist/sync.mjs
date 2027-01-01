import {createRecordId} from './collection.mjs';
export const canonical=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
// The sync baseline only ever answers "has this device changed since the
// last agreed copy?", so store a hash of the canonical payload rather
// than the payload itself: a large collection no longer duplicates
// itself into localStorage (and risks quota errors that read as
// "offline"). Two cyrb64 passes with different seeds plus the length
// make an accidental match negligible for one person's collection; the
// hash is a change check, never a security boundary.
export function baselineHash(text){
  const pass=seed=>{let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
    for(let i=0;i<text.length;i++){const ch=text.charCodeAt(i);
      h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
    h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
    h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
    return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0');};
  return `${text.length}:${pass(0)}:${pass(0x9e3779b9)}`;
}
export const payloadHash=payload=>baselineHash(canonical(payload));
export class AccountSync {
  constructor({snapshot,apply,hasLocalEdits,storage,fetcher=(...args)=>globalThis.fetch(...args),onStatus=()=>{}}){Object.assign(this,{snapshot,apply,hasLocalEdits,storage,fetcher,onStatus});this.busy=false;this.conflict=null;this.timer=null;this.again=false;this.meta=null;try{const m=JSON.parse(storage.getItem('sillage-sync-meta-v1'));
      if(m&&Number.isSafeInteger(m.revision)&&typeof m.baselineHash==='string')this.meta={revision:m.revision,baselineHash:m.baselineHash,account:m.account};
      else if(m&&Number.isSafeInteger(m.revision)&&typeof m.baseline==='string'){
        // Older copies stored the whole payload as the baseline; shrink
        // it to its hash on first load so the space comes back.
        this.meta={revision:m.revision,baselineHash:baselineHash(m.baseline),account:m.account};
        try{storage.setItem('sillage-sync-meta-v1',JSON.stringify(this.meta));}catch{}
      }}catch{}}
  status(state,message){this.state=state;this.message=message;this.onStatus({state,message,remote:this.conflict});}
  setConflict(remote){this.conflict=remote;
    try{this.conflictLocalHash=payloadHash(this.snapshot());}catch{this.conflictLocalHash=null;}}
  changed(){clearTimeout(this.timer);this.timer=setTimeout(()=>this.run(),900);if(this.state!=='conflict')this.status('pending','Changes saved on this device · waiting to sync');}
  remember(revision,payload,account){this.meta={revision,baselineHash:payloadHash(payload),account};
    // A full store must not turn a successful sync into an "offline"
    // error: the in-memory baseline still guards this session, and the
    // next load simply re-checks against the account copy.
    try{this.storage.setItem('sillage-sync-meta-v1',JSON.stringify(this.meta));}catch{}}
  matchesBaseline(payload){return Boolean(this.meta)&&payloadHash(payload)===this.meta.baselineHash;}
  async request(method,body){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{
    const response=await this.fetcher('./api/state',{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(response.status===401)throw Error('Sign in to sync. Changes remain on this device.');
    if(response.status===404)throw Error('Account sync is unavailable on this copy of Sillage. Changes remain on this device.');
    if(!response.headers?.get('Content-Type')?.includes('application/json'))throw Error('Sign in or reconnect to sync. Changes remain on this device.');
    const data=await response.json();if(response.status===409)return {conflict:true,...data};if(!response.ok)throw Error(data.error||'Sync is unavailable. Changes remain on this device.');return data;
  }finally{clearTimeout(timer);}}
  async push(remote,payload){const result=await this.request('PUT',{revision:remote.revision,operationId:createRecordId(),payload});if(result.conflict){this.setConflict(await this.request('GET'));this.status('conflict','Another device saved changes. Review both copies in Data & backup.');return;}
    this.remember(result.revision,payload,remote.account);this.status('synced','Saved to your account');if(!this.matchesBaseline(this.snapshot()))this.again=true;
  }
  async run(){if(this.busy){this.again=true;return;}if(this.conflict)return;
    this.busy=true;this.status('syncing','Syncing your collection…');
    try{const remote=await this.request('GET'),local=this.snapshot(),same=remote.payload&&canonical(remote.payload)===canonical(local);
      if(same){this.remember(remote.revision,local,remote.account);this.status('synced','Saved to your account');}
      else if(this.meta?.account&&remote.account!==this.meta.account){this.setConflict(remote);this.status('conflict','This browser has data from another account. Review both copies in Data & backup.');}
      else if(!remote.payload){if(this.meta&&this.matchesBaseline(local)&&this.meta.revision>0){this.setConflict(remote);this.status('conflict','The account copy changed. Review both copies before saving.');}else await this.push(remote,local);}
      else if((!this.meta&&!this.hasLocalEdits())||(this.meta&&this.matchesBaseline(local))){await this.apply(remote.payload);this.remember(remote.revision,remote.payload,remote.account);this.status('synced','Updated from your account');}
      else if(this.meta&&remote.revision===this.meta.revision)await this.push(remote,local);
      else{this.setConflict(remote);this.status('conflict','Both copies have changes. Review them in Data & backup.');}
    }catch(error){this.status('offline',error.name==='AbortError'?'Sync timed out. Changes remain on this device.':error instanceof TypeError?'Unable to connect. Changes remain on this device.':error.message);}
    finally{this.busy=false;if(this.again&&!this.conflict){this.again=false;this.changed();}}
  }
  async resolve(choice){if(!this.conflict||this.busy)return;this.busy=true;try{const latest=await this.request('GET');
      if(latest.revision!==this.conflict.revision){this.setConflict(latest);this.status('conflict','The account copy changed again. Review the latest copy.');return;}
      if(choice==='cloud'){
        // Edits made while the conflict sat open were not part of the
        // choice the wearer reviewed: warn once and re-baseline, so
        // replacing them takes a second, informed choice.
        const localHash=payloadHash(this.snapshot());
        if(this.conflictLocalHash&&localHash!==this.conflictLocalHash){
          this.conflictLocalHash=localHash;
          this.status('conflict','You edited this device since the conflict appeared. Review both copies again, then choose once more to replace your edits with the account copy.');
          return;
        }
        const payload=latest.payload||{version:1,records:[],saved:[],journal:{version:1,ratings:{},entries:[]}};await this.apply(payload);this.remember(latest.revision,payload,latest.account);this.conflict=null;this.status('synced','Using your account copy');}
      else if(choice==='device'){this.conflict=null;await this.push(latest,this.snapshot());}
    }catch(error){this.status('offline',error.message);}finally{this.busy=false;}
  }
}
