import test from 'node:test';
import assert from 'node:assert/strict';
import {cacheKind,cacheable,authenticationGate} from '../dist/offline-policy.mjs';
import {readFileSync} from 'node:fs';
const scope='https://sillage.test/explorer/';
test('offline policy excludes account APIs, authentication, other sites and writes',()=>{
  for(const path of ['api/state','signin-with-chatgpt','signout-with-chatgpt','callback'])assert.equal(cacheKind({url:new URL(path,scope),method:'GET',mode:'navigate'},scope),'bypass');
  assert.equal(cacheKind({url:'https://elsewhere.test/app.js',method:'GET'},scope),'bypass');
  assert.equal(cacheKind({url:scope+'app.js',method:'PUT'},scope),'bypass');
  assert.equal(cacheKind({url:scope+'personal-data.json',method:'GET'},scope),'bypass');
});
test('offline shell, module and photo requests respect the deployment subpath',()=>{
  assert.equal(cacheKind({url:scope+'index.html',method:'GET',mode:'navigate'},scope),'navigation');
  assert.equal(cacheKind({url:scope+'journal.mjs',method:'GET'},scope),'asset');
  assert.equal(cacheKind({url:scope+'assets/bottles/example.jpg',method:'GET'},scope),'image');
});
test('a sign-in gate cannot replace the cached application shell',async()=>{
  assert(!await cacheable(new Response('<h1>Sign in required</h1>',{headers:{'Content-Type':'text/html'}}),'navigation'));
  assert(await cacheable(new Response('<html data-sillage-app>',{headers:{'Content-Type':'text/html'}}),'navigation'));
  assert(!await cacheable(new Response('<h1>Sign in</h1>',{headers:{'Content-Type':'text/html'}}),'asset'));
});
test('install metadata uses portable paths and correctly sized app icons',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../dist/manifest.webmanifest',import.meta.url)));
  assert.equal(manifest.scope,'./');assert.equal(manifest.display,'standalone');
  for(const icon of manifest.icons){const bytes=readFileSync(new URL('../dist/'+icon.src,import.meta.url)),size=Number(icon.sizes.split('x')[0]);assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);}
});

import {OfflineSupport,isStandalone,installSnoozed,snoozeInstall,installDismissedKey} from '../dist/offline.mjs';
const fakeStorage=()=>{const map=new Map();return{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
function fakeEnv({standalone=false,waiting=null,controller={},storage=fakeStorage()}={}){
  const listeners={},docListeners={},registration={waiting,installing:null,updates:0,
    addEventListener(){},async update(){this.updates++;}};
  const env={
    storage,isSecureContext:true,now:()=>env.clock,clock:1_000_000,
    setTimeout:(fn,ms)=>{env.timers.push({fn,ms});return env.timers.length;},timers:[],
    window:{matchMedia:query=>({matches:standalone&&query.includes('standalone')}),
      addEventListener:(name,fn)=>listeners[name]=fn,
      document:{visibilityState:'visible',addEventListener:(name,fn)=>docListeners[name]=fn}},
    navigator:{standalone:false,serviceWorker:{controller,
      addEventListener(){},register:async()=>registration,ready:Promise.resolve(registration)}},
    location:{reloads:0,reload(){this.reloads++;}},
  };
  return {env,listeners,docListeners,registration};
}
const installEvent=outcome=>({prevented:false,preventDefault(){this.prevented=true;},
  prompt:async()=>{},userChoice:Promise.resolve({outcome})});

test('install prompt is held, snoozed on dismissal and cleared on install',async()=>{
  const {env,listeners}=fakeEnv();
  const support=new OfflineSupport(()=>{},env);
  await support.start();
  assert.equal(support.status.installable,false);
  const event=installEvent('dismissed');
  listeners.beforeinstallprompt(event);
  assert.equal(event.prevented,true,'the browser mini-infobar is held back');
  assert.equal(support.status.installable,true);
  assert.equal(await support.install(),'dismissed');
  assert.equal(support.status.installable,false);
  assert.ok(installSnoozed(env.storage,env.clock),'dismissal snoozes the offer');
  listeners.beforeinstallprompt(installEvent('accepted'));
  assert.equal(support.status.installable,false,'snoozed offers stay hidden');
  env.clock+=31*24*60*60*1000;
  listeners.beforeinstallprompt(installEvent('accepted'));
  assert.equal(support.status.installable,true,'the offer returns after the snooze');
  assert.equal(await support.install(),'accepted');
  listeners.appinstalled();
  assert.equal(support.status.installed,true);
  assert.equal(env.storage.getItem(installDismissedKey),null);
  // "Not now" in the banner snoozes the same way.
  const again=fakeEnv();const second=new OfflineSupport(()=>{},again.env);
  await second.start();again.listeners.beforeinstallprompt(installEvent('accepted'));
  second.dismissInstall();
  assert.equal(second.status.installable,false);
  assert.ok(installSnoozed(again.env.storage,again.env.clock));
});

test('offline setup keeps matchMedia bound to its window',()=>{
  const {env}=fakeEnv({standalone:true});
  env.window.matchMedia=function(query){
    if(this!==env.window)throw new TypeError('Illegal invocation');
    return {matches:query==='(display-mode: standalone)'};
  };
  const support=new OfflineSupport(()=>{},env);
  assert.equal(support.status.installed,true);
});
test('standalone detection fails safe when matchMedia throws',()=>{
  const matchMedia=()=>{throw new TypeError('Illegal invocation');};
  assert.equal(isStandalone({matchMedia,navigator:{standalone:true}}),true);
  assert.equal(isStandalone({matchMedia,navigator:{}}),false);
});
test('standalone installs are recognised and never offered install again',async()=>{
  assert.equal(isStandalone({matchMedia:()=>({matches:true}),navigator:{}}),true);
  assert.equal(isStandalone({matchMedia:()=>({matches:false}),navigator:{standalone:true}}),true,'iOS home-screen');
  assert.equal(isStandalone({matchMedia:()=>({matches:false}),navigator:{}}),false);
  const {env,listeners}=fakeEnv({standalone:true});
  const support=new OfflineSupport(()=>{},env);
  await support.start();
  assert.equal(support.status.installed,true);
  assert.match(support.status.message,/Installed and ready for offline use/);
  listeners.beforeinstallprompt(installEvent('accepted'));
  assert.equal(support.status.installable,false);
  snoozeInstall(env.storage,env.clock);
  assert.equal(installSnoozed(env.storage,env.clock+29*24*60*60*1000),true);
  assert.equal(installSnoozed(env.storage,env.clock+31*24*60*60*1000),false);
});

test('a waiting worker is an update only beside a controller, and applying reloads',async()=>{
  const waiting={messages:[],postMessage(message){this.messages.push(message);}};
  const {env}=fakeEnv({waiting});
  const support=new OfflineSupport(()=>{},env);
  await support.start();
  assert.equal(support.status.update,true);
  support.applyUpdate();
  support.applyUpdate();
  assert.deepEqual(waiting.messages,[{type:'APPLY_UPDATE'}],'applied once');
  const fallback=env.timers.find(timer=>timer.ms===4000);
  assert.ok(fallback,'a reload fallback is armed if controllerchange never fires');
  fallback.fn();
  assert.equal(env.location.reloads,1);
  // First install: no controller yet, so no phantom update offer.
  const first=fakeEnv({waiting,controller:null});
  const fresh=new OfflineSupport(()=>{},first.env);
  await fresh.start();
  assert.equal(fresh.status.update,false);
});

test('long-lived copies check for updates at most hourly',async()=>{
  const {env,listeners,docListeners,registration}=fakeEnv();
  const support=new OfflineSupport(()=>{},env);
  await support.start();
  listeners.online();docListeners.visibilitychange();
  await Promise.resolve();
  assert.equal(registration.updates,0,'fresh registration does not re-check');
  env.clock+=61*60*1000;
  listeners.online();
  await Promise.resolve();await Promise.resolve();
  assert.equal(registration.updates,1);
  listeners.online();docListeners.visibilitychange();
  await Promise.resolve();
  assert.equal(registration.updates,1,'checks are throttled');
});

test('manifest icons declare any and maskable purposes separately',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../dist/manifest.webmanifest',import.meta.url)));
  const purposes=new Set(manifest.icons.map(icon=>icon.purpose));
  assert.deepEqual([...purposes].sort(),['any','maskable']);
  for(const size of ['192x192','512x512'])
    for(const purpose of ['any','maskable'])
      assert.ok(manifest.icons.some(icon=>icon.sizes===size&&icon.purpose===purpose),`${size} ${purpose}`);
  assert.ok(!('screenshots' in manifest),'no screenshots until real captures exist');
  const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
  assert.match(html,/id="pwa-status"/,'install and update offers have a visible banner');
  assert.match(html,/name="color-scheme" content="dark"/);
  const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  assert.match(app,/data-dismiss-install/);
  assert.match(app,/data-dismiss-update/);
  assert.match(app,/Back online · changes will sync\./);
  assert.match(app,/You are using the installed app\./);
});

test('a guide redirect stub is not a sign-in gate and never purges the cache',async()=>{
  // Ten published guide stubs (cedar -> cedarwood etc.) are meta-refresh
  // pages without the app marker; the worker used to read one as an auth
  // gate and delete every offline cache when an old link was followed.
  const stub='<html><head><meta http-equiv="refresh" content="0; url=cedarwood.html"></head></html>';
  const html={'Content-Type':'text/html'};
  assert.equal(await authenticationGate(new Response(stub,{headers:html}),'navigation'),false);
  assert.equal(await cacheable(new Response(stub,{headers:html}),'navigation'),false);
  assert.equal(await authenticationGate(new Response('<h1>Log in</h1>',{headers:html}),'navigation'),true);
  assert.equal(await authenticationGate(new Response('<html data-sillage-app>',{headers:html}),'navigation'),false);
});
