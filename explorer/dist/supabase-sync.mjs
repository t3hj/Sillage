// Account sync through Supabase: the ./api/state protocol as PostgREST
// calls on sync_state, one row per account. Sign-in is optional; the
// client loads only with a stored session, a sign-in return, or on request.
import {validSyncPayload} from './storage.mjs';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './backend.mjs';
export {SUPABASE_URL,SUPABASE_ANON_KEY};
const SITE_URL='https://t3hj.github.io/Sillage/';
const TABLE='sync_state';
// Pinned exactly: an unpinned "@2" would let a CDN-side minor release
// (or a compromised one) reach signed-in wearers unreviewed. Bump this
// deliberately, with the sync tests, never by drift.
const CLIENT_MODULE='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';
const MAX_PAYLOAD_BYTES=1800000;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const unavailable=()=>json({error:'Account sync is unavailable on this copy of Sillage.'},404);
const notSignedIn=()=>json({error:'Sign in to sync.'},401);
async function loadClient(){
  const {createClient}=await import(CLIENT_MODULE);
  return createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}});
}
export function createSupabaseSync({clientFactory=loadClient,fetchImpl=globalThis.fetch,storage=globalThis.localStorage,location=globalThis.location}={}){
  let clientPromise=null;
  const authCallbacks=new Set();
  let authWired=false;
  // A session is only plausible when the auth client has stored one on
  // this device, or this page load is the return from a sign-in link or
  // provider. Anything else is a signed-out visit and stays fully local.
  const authLikely=()=>{
    try{
      const params=new URLSearchParams(`${location?.search||''}&${String(location?.hash||'').replace(/^#\/?/,'')}`);
      if(params.has('code')||params.has('access_token')||params.has('refresh_token'))return true;
    }catch{}
    try{
      for(let i=0;i<(storage?.length||0);i++){
        const key=storage.key(i);
        if(typeof key==='string'&&key.startsWith('sb-')&&key.endsWith('-auth-token'))return true;
      }
    }catch{}
    return false;
  };
  const getClient=()=>{
    if(!clientPromise)clientPromise=Promise.resolve().then(clientFactory).then(client=>{
      if(client&&!authWired){
        authWired=true;
        client.auth.onAuthStateChange((_event,session)=>{
          for(const callback of authCallbacks)callback(session);
        });
      }
      return client;
    }).catch(()=>{clientPromise=null;authWired=false;return null;});
    return clientPromise;
  };
  // Load straight away only when a sign-in link may have landed here or a
  // session is stored, so both are picked up while the page is open.
  if(authLikely())getClient();
  const restHeaders=session=>({apikey:SUPABASE_ANON_KEY,Authorization:`Bearer ${session.access_token}`,Accept:'application/json','Content-Type':'application/json'});
  const restUrl=(query='')=>`${SUPABASE_URL}/rest/v1/${TABLE}${query}`;
  async function fetchRow(session,signal){
    const response=await fetchImpl(restUrl(`?select=revision,payload&user_id=eq.${encodeURIComponent(session.user.id)}`),{headers:restHeaders(session),signal});
    if(!response.ok)throw Error('Sync is unavailable. Changes remain on this device.');
    const rows=await response.json();
    return Array.isArray(rows)?rows[0]||null:null;
  }
  const conflictResponse=row=>json({conflict:true,account:row?.account,revision:row?row.revision:0,payload:row?row.payload:null},409);
  async function stateFetcher(url,options={}){
    if(!clientPromise&&!authLikely())return notSignedIn();
    const client=await getClient();
    if(!client)return unavailable();
    let session=null;
    try{const {data}=await client.auth.getSession();session=data.session||null;}
    catch{return unavailable();}
    if(!session)return notSignedIn();
    const method=options.method||'GET';
    if(method==='GET'){
      const row=await fetchRow(session,options.signal);
      return json(row?{account:session.user.id,revision:row.revision,payload:row.payload}:{account:session.user.id,revision:0,payload:null});
    }
    if(method!=='PUT')return json({error:'Method not allowed.'},405);
    let body;
    try{body=JSON.parse(options.body||'');}
    catch{return json({error:'The saved data is incomplete or invalid.'},400);}
    if(!body||typeof body!=='object'||Array.isArray(body)||!Number.isSafeInteger(body.revision)||body.revision<0||!validSyncPayload(body.payload))return json({error:'The saved data is incomplete or invalid.'},400);
    if(new TextEncoder().encode(options.body).byteLength>MAX_PAYLOAD_BYTES)return json({error:'This collection is too large to sync. Export a backup to keep all your data.'},413);
    if(body.revision===0){
      const response=await fetchImpl(restUrl(),{method:'POST',headers:{...restHeaders(session),Prefer:'return=representation'},body:JSON.stringify({user_id:session.user.id,revision:1,payload:body.payload}),signal:options.signal});
      if(response.ok)return json({revision:1});
      if(response.status===409){
        const row=await fetchRow(session,options.signal);
        return conflictResponse(row?{account:session.user.id,revision:row.revision,payload:row.payload}:null);
      }
      throw Error('Sync is unavailable. Changes remain on this device.');
    }
    const response=await fetchImpl(restUrl(`?user_id=eq.${encodeURIComponent(session.user.id)}&revision=eq.${body.revision}`),{method:'PATCH',headers:{...restHeaders(session),Prefer:'return=representation'},body:JSON.stringify({payload:body.payload,revision:body.revision+1,updated_at:new Date().toISOString()}),signal:options.signal});
    if(!response.ok)throw Error('Sync is unavailable. Changes remain on this device.');
    const rows=await response.json();
    if(Array.isArray(rows)&&rows.length)return json({revision:body.revision+1});
    const row=await fetchRow(session,options.signal);
    return conflictResponse(row?{account:session.user.id,revision:row.revision,payload:row.payload}:null);
  }
  async function getSession(){
    if(!clientPromise&&!authLikely())return null;
    const client=await getClient();
    if(!client)return null;
    const {data}=await client.auth.getSession();
    return data.session||null;
  }
  async function signInWithOtp(email){
    const client=await getClient();
    if(!client)return {error:new Error('Account sync is unavailable on this copy of Sillage.')};
    return client.auth.signInWithOtp({email,options:{emailRedirectTo:SITE_URL}});
  }
  async function signInWithOAuth(provider){
    const client=await getClient();
    if(!client)return {error:new Error('Account sync is unavailable on this copy of Sillage.')};
    return client.auth.signInWithOAuth({provider,options:{redirectTo:SITE_URL}});
  }
  // Delete the synced copy, then sign out. The sign-in identity itself is
  // held by the auth provider; removing the sync row removes everything
  // Sillage stored about the collection. Device data is untouched — the
  // caller decides what happens locally.
  async function deleteSyncedData(){
    const client=await getClient();
    if(!client)return {error:new Error('Account sync is unavailable on this copy of Sillage.')};
    let session=null;
    try{const {data}=await client.auth.getSession();session=data.session||null;}catch{return {error:new Error('Sync is unavailable. Nothing was deleted.')};}
    if(!session)return {error:new Error('Sign in to delete your synced data.')};
    // The account row goes first: until it is gone, a failure really
    // has changed nothing. After it, a failure is reported as the
    // partial deletion it is, never as "nothing has changed".
    let response;
    try{
      response=await fetchImpl(restUrl(`?user_id=eq.${encodeURIComponent(session.user.id)}`),{method:'DELETE',headers:{...restHeaders(session),Prefer:'return=representation'}});
    }catch{return {error:new Error('Your synced data could not be deleted. Nothing has changed; try again.')};}
    if(!response.ok)return {error:new Error('Your synced data could not be deleted. Nothing has changed; try again.')};
    const rows=await response.json().catch(()=>[]);
    const partial=()=>({error:new Error('Your synced collection copy was deleted, but community votes or photo submissions may remain. Try again to finish deleting them.')});
    // Community votes go too. A 404 means the votes migration was
    // never applied, so there are no server votes to delete.
    try{
      const votes=await fetchImpl(`${SUPABASE_URL}/rest/v1/rpc/delete_my_scent_votes`,{method:'POST',headers:restHeaders(session),body:'{}'});
      if(!votes.ok&&votes.status!==404)return partial();
    }catch{return partial();}
    // Unpublished bottle photo submissions go too; row level security
    // only lets a wearer delete their pending or rejected rows, so an
    // approved photo's provenance record survives until a takedown.
    // A 404 means the submissions table was never applied.
    try{
      const photos=await fetchImpl(`${SUPABASE_URL}/rest/v1/ugc_bottle_photos?status=in.(pending-moderation,rejected)`,{method:'DELETE',headers:{...restHeaders(session),Prefer:'return=minimal'}});
      if(!photos.ok&&photos.status!==404)return partial();
    }catch{return partial();}
    const signedOut=await client.auth.signOut();
    if(signedOut?.error)return {error:new Error('Your synced data was deleted, but signing out failed. Sign out manually.')};
    return {error:null,deleted:Array.isArray(rows)?rows.length:0};
  }
  async function signOut(){
    const client=await getClient();
    if(!client)return {error:new Error('Account sync is unavailable on this copy of Sillage.')};
    return client.auth.signOut();
  }
  function onAuthStateChange(callback){
    authCallbacks.add(callback);
    // Signed-out visits stay local: the callback is wired when the client
    // loads for a stored session, a sign-in return or an explicit sign-in.
    if(clientPromise||authLikely())getClient();
    return ()=>authCallbacks.delete(callback);
  }
  return {fetcher:stateFetcher,getSession,signInWithOtp,signInWithOAuth,signOut,deleteSyncedData,onAuthStateChange};
}
