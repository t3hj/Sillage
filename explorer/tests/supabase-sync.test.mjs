import test from 'node:test';
import assert from 'node:assert/strict';
import {createSupabaseSync} from '../dist/supabase-sync.mjs';
const session={user:{id:'user-1',email:'a@example.com'},access_token:'token-1'};
const payload={version:1,records:[],saved:[],journal:{version:1,ratings:{},entries:[]}};
// A small stand-in for PostgREST over the sync_state table: one row, keyed
// by account, with the same guarded-write behaviour the adapter relies on.
function fakePostgrest(){
  let row=null;
  const calls=[];
  const fetchImpl=async(url,options={})=>{
    const method=options.method||'GET',parsed=new URL(url);
    calls.push({method,path:parsed.pathname,query:parsed.search});
    if(parsed.pathname.endsWith('/rpc/delete_my_scent_votes'))return Response.json(0);
    if(parsed.pathname.endsWith('/ugc_bottle_photos'))return new Response(null,{status:204});
    if(method==='GET')return Response.json(row?[{revision:row.revision,payload:row.payload}]:[]);
    if(method==='POST'){
      const body=JSON.parse(options.body);
      if(row)return Response.json({message:'duplicate key value violates unique constraint'}, {status:409});
      row={revision:body.revision,payload:body.payload};
      return Response.json([row]);
    }
    if(method==='PATCH'){
      const wanted=Number(parsed.searchParams.get('revision').slice(3)),body=JSON.parse(options.body);
      if(row&&row.revision===wanted){row={revision:body.revision,payload:body.payload};return Response.json([row]);}
      return Response.json([]);
    }
    if(method==='DELETE'){const gone=row?[row]:[];row=null;return Response.json(gone);}
    return Response.json({message:'not allowed'},{status:405});
  };
  return {fetchImpl,calls,get row(){return row;},set row(value){row=value;}};
}
function fakeClient(current=session){
  const calls={otp:[],oauth:[],signOut:0};
  const listeners=new Set();
  const client={auth:{
    getSession:async()=>({data:{session:current}}),
    signInWithOtp:async(args)=>{calls.otp.push(args);return {data:{},error:null};},
    signInWithOAuth:async(args)=>{calls.oauth.push(args);return {data:{},error:null};},
    signOut:async()=>{calls.signOut++;return {error:null};},
    onAuthStateChange:(callback)=>{listeners.add(callback);return {data:{subscription:{unsubscribe(){listeners.delete(callback);}}}};},
  }};
  return {client,calls,emit(next){for(const listener of listeners)listener('SIGNED_IN',next);}};
}
// A stored auth token is what marks a device as signed in; without one
// the client library is never loaded (see the lazy-loading tests below).
const storedSession={length:1,key:i=>i===0?'sb-project-auth-token':null};
const setup=(clientOverride,postgrest=fakePostgrest())=>{
  const {client,calls,emit}=clientOverride||fakeClient();
  const sync=createSupabaseSync({clientFactory:async()=>client,fetchImpl:postgrest.fetchImpl,storage:storedSession,location:{search:'',hash:''}});
  return {sync,postgrest,calls,emit};
};
test('GET with no account row reports revision 0 and no payload',async()=>{
  const {sync}=setup();
  const response=await sync.fetcher('./api/state',{method:'GET'});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Content-Type'),'application/json');
  assert.deepEqual(await response.json(),{account:'user-1',revision:0,payload:null});
});
test('GET with an account row returns its revision and payload',async()=>{
  const {sync,postgrest}=setup();
  postgrest.row={revision:3,payload};
  assert.deepEqual(await (await sync.fetcher('./api/state',{method:'GET'})).json(),{account:'user-1',revision:3,payload});
});
test('PUT revision 0 inserts the first account row at revision 1',async()=>{
  const {sync,postgrest}=setup();
  const response=await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,operationId:'first',payload})});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{revision:1});
  assert.deepEqual(postgrest.row,{revision:1,payload});
});
test('PUT with the current revision updates and bumps it',async()=>{
  const {sync,postgrest}=setup();
  postgrest.row={revision:2,payload};
  const next={...payload,saved:['example']};
  const response=await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:2,operationId:'next',payload:next})});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{revision:3});
  assert.deepEqual(postgrest.row,{revision:3,payload:next});
});
test('PUT with a stale revision returns the current row as a conflict',async()=>{
  const {sync,postgrest}=setup();
  postgrest.row={revision:4,payload};
  const response=await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:2,operationId:'stale',payload})});
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{conflict:true,account:'user-1',revision:4,payload});
});
test('PUT revision 0 when a row already exists returns the current row as a conflict',async()=>{
  const {sync,postgrest}=setup();
  postgrest.row={revision:1,payload};
  const response=await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,operationId:'late-first',payload})});
  assert.equal(response.status,409);
  assert.deepEqual(await response.json(),{conflict:true,account:'user-1',revision:1,payload});
});
test('an invalid PUT body is rejected without touching the account row',async()=>{
  const {sync,postgrest}=setup();
  for(const body of ['not json','{"revision":"one","payload":{}}','{"revision":0}']){
    const response=await sync.fetcher('./api/state',{method:'PUT',body});
    assert.equal(response.status,400);
  }
  assert.equal(postgrest.row,null);
});
test('an oversized PUT is rejected without touching the account row',async()=>{
  const {sync,postgrest}=setup();
  const big={...payload,note:'x'.repeat(1800000)};
  const response=await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,operationId:'big',payload:big})});
  assert.equal(response.status,413);
  assert.equal(postgrest.row,null);
});
test('no signed-in session answers 401 on both reads and writes',async()=>{
  const {sync}=setup(fakeClient(null));
  assert.equal((await sync.fetcher('./api/state',{method:'GET'})).status,401);
  assert.equal((await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,operationId:'x',payload})})).status,401);
});
test('an unreachable client library reports sync unavailable instead of breaking',async()=>{
  const sync=createSupabaseSync({clientFactory:async()=>{throw Error('offline');},fetchImpl:async()=>{throw Error('should not be called');},storage:storedSession,location:{search:'',hash:''}});
  const response=await sync.fetcher('./api/state',{method:'GET'});
  assert.equal(response.status,404);
  assert.match((await response.json()).error,/unavailable/);
  assert.equal((await sync.getSession()),null);
  assert.match((await sync.signInWithOtp('a@example.com')).error.message,/unavailable/);
});
test('auth helpers pass the email, provider and redirect through',async()=>{
  const {sync,calls}=setup();
  await sync.signInWithOtp('a@example.com');
  assert.equal(calls.otp.length,1);
  assert.equal(calls.otp[0].email,'a@example.com');
  assert.equal(calls.otp[0].options.emailRedirectTo,'https://t3hj.github.io/Sillage/');
  await sync.signInWithOAuth('google');
  assert.equal(calls.oauth.length,1);
  assert.equal(calls.oauth[0].provider,'google');
  assert.equal(calls.oauth[0].options.redirectTo,'https://t3hj.github.io/Sillage/');
  await sync.signOut();
  assert.equal(calls.signOut,1);
});
test('auth state changes reach the listener with the new session',async()=>{
  const {sync,emit}=setup();
  let seen='not-called';
  sync.onAuthStateChange(next=>{seen=next;});
  await new Promise(resolve=>setTimeout(resolve,0));
  emit(session);
  assert.equal(seen,session);
  emit(null);
  assert.equal(seen,null);
});
test('PUT with a malformed sync payload is rejected without touching the account row',async()=>{
  const {sync,postgrest}=setup();
  const response=await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,payload:{version:1,records:[{id:'x'}],saved:[],journal:{version:1,ratings:{},entries:[]}}})});
  assert.equal(response.status,400);
  assert.equal(postgrest.row,null);
});
test('deleteSyncedData removes the account row and signs out',async()=>{
  const {sync,postgrest,calls}=setup();
  await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,payload})});
  assert.ok(postgrest.row);
  const result=await sync.deleteSyncedData();
  assert.equal(result.error,null);
  assert.equal(result.deleted,1);
  assert.equal(postgrest.row,null);
  assert.equal(calls.signOut,1);
  assert.ok(postgrest.calls.some(call=>call.path.endsWith('/rpc/delete_my_scent_votes')),
    'community votes are deleted with the synced copy');
  assert.ok(postgrest.calls.some(call=>call.method==='DELETE'&&call.path.endsWith('/ugc_bottle_photos')),
    'unpublished bottle photo submissions are deleted with the synced copy');
  const again=await sync.deleteSyncedData();
  assert.equal(again.error,null);
  assert.equal(again.deleted,0);
});

test('a signed-out visit never loads the client library or touches the network',async()=>{
  let loads=0;
  const {client}=fakeClient();
  const sync=createSupabaseSync({
    clientFactory:async()=>{loads++;return client;},
    fetchImpl:async()=>{throw Error('should not be called');},
    storage:{length:1,key:()=>'sillage-journal-v1'},
    location:{search:'',hash:'#journal'},
  });
  sync.onAuthStateChange(()=>{});
  assert.equal((await sync.fetcher('./api/state',{method:'GET'})).status,401);
  assert.equal(await sync.getSession(),null);
  assert.equal(loads,0);
  // Asking to sign in is the explicit step that loads it.
  await sync.signInWithOtp('a@example.com');
  assert.equal(loads,1);
});
test('a sign-in return in the URL loads the client so the session is picked up',async()=>{
  let loads=0;
  const {client}=fakeClient();
  const sync=createSupabaseSync({
    clientFactory:async()=>{loads++;return client;},
    fetchImpl:fakePostgrest().fetchImpl,
    storage:{length:0,key:()=>null},
    location:{search:'?code=pkce-code',hash:''},
  });
  assert.equal((await sync.fetcher('./api/state',{method:'GET'})).status,200);
  assert.equal(loads,1);
});

test('deleteSyncedData still works before the votes migration is applied',async()=>{
  const postgrest=fakePostgrest();
  const fetchImpl=async(url,options={})=>String(url).includes('/rpc/delete_my_scent_votes')
    ? Response.json({message:'function not found'},{status:404})
    : postgrest.fetchImpl(url,options);
  const {client}=fakeClient();
  const sync=createSupabaseSync({clientFactory:async()=>client,fetchImpl,storage:storedSession,location:{search:'',hash:''}});
  await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,payload})});
  const result=await sync.deleteSyncedData();
  assert.equal(result.error,null,'no votes table yet means no server votes to delete');
  assert.equal(result.deleted,1);
  assert.equal(postgrest.row,null);
});
test('a partial deletion is reported as partial, never as unchanged',async()=>{
  const postgrest=fakePostgrest();
  const fetchImpl=async(url,options={})=>String(url).includes('/rpc/delete_my_scent_votes')
    ? Response.json({message:'boom'},{status:500})
    : postgrest.fetchImpl(url,options);
  const {client}=fakeClient();
  const sync=createSupabaseSync({clientFactory:async()=>client,fetchImpl,storage:storedSession,location:{search:'',hash:''}});
  await sync.fetcher('./api/state',{method:'PUT',body:JSON.stringify({revision:0,payload})});
  const result=await sync.deleteSyncedData();
  assert.equal(postgrest.row,null,'the account row really is gone');
  assert.match(result.error.message,/collection copy was deleted/);
  assert.doesNotMatch(result.error.message,/Nothing has changed/);
});
