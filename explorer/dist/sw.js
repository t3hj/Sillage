import {cacheKind,cacheable,authenticationGate} from './offline-policy.mjs';
const CACHE='sillage-offline-v28',scope=self.registration.scope;
// Everything the app needs offline, including the privacy and data pages
// (previously only the shell was cached, so those links fell back to it)
// and both halves of the split catalogue.
const files=['index.html','privacy.html','data-notice.html','for-brands.html','404.html','app.js','engine.mjs','collection.mjs','wishlist.mjs','price.mjs','weather.mjs','location.mjs','journal.mjs','scent-calendar.mjs','insights.mjs','wardrobe.mjs','discovery.mjs','share-card.mjs','community.mjs','votes.mjs','ugc-photo.mjs','ugc-upload.mjs','brand-submission.mjs','brand-form.mjs','brand.css','demo-wardrobe.mjs','bulk-import.mjs','first-run.mjs','verdicts.mjs','search.mjs','search-suggest.mjs','detail-extras.mjs','accords.mjs','compare.mjs','blind-buy.mjs','storage.mjs','sync.mjs','supabase-sync.mjs','backend.mjs','offline.mjs','offline-policy.mjs','style.css','theme.css','design.css','notes.css','icon.svg','manifest.webmanifest','app-icon-192.png','app-icon-512.png','catalogue-index.json','catalogue-details.json','collection.json','wishlist.json','wearing.json','photos-index.json'];
const purge=async()=>{for(const key of await caches.keys())if(key.startsWith('sillage-offline-'))await caches.delete(key);};
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try{
    // In parallel: the old sequential loop fetched 31 files one round
    // trip at a time before the offline copy was ready.
    await Promise.all(files.map(async file=>{
      const url=new URL(file,scope).href,response=await fetch(url,{credentials:'same-origin',cache:'reload'});
      if(!await cacheable(response,file.endsWith('.html')?'navigation':'asset'))throw Error('Offline copy could not be verified.');
      await cache.put(url,response);
    }));
  }catch(error){await caches.delete(CACHE);throw error;}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('sillage-offline-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('message',event=>{if(event.data?.type==='APPLY_UPDATE')self.skipWaiting();});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(url.origin===new URL(scope).origin&&/\/(signout-with-chatgpt)(?:\?|$|\/)/.test(url.href)){event.respondWith(purge().then(()=>fetch(request)));return;}
  const kind=cacheKind(request,scope);if(kind==='bypass')return;
  const store=async(cache,response)=>{
    if(await authenticationGate(response,kind)){await purge();return false;}
    if(await cacheable(response,kind)){
      await cache.put(request,response.clone());
      if(kind==='image'){const keys=(await cache.keys()).filter(key=>new URL(key.url).pathname.includes('/assets/bottles/'));for(const key of keys.slice(0,Math.max(0,keys.length-100)))await cache.delete(key);}
    }
    return true;
  };
  const offline=async cache=>{
    const stored=await cache.match(request);if(stored)return stored;
    if(kind==='navigation'){
      // Known pages serve their own cached copy; anything else gets the
      // app shell, matching the online 404's route back into Sillage.
      const page=url.pathname.split('/').pop();
      if(['privacy.html','data-notice.html','for-brands.html'].includes(page)){const copy=await cache.match(new URL(page,scope).href);if(copy)return copy;}
      const shell=await cache.match(new URL('index.html',scope).href);if(shell)return shell;
    }
    return new Response(kind==='image'?'':'This page is not available offline yet.',{status:503,headers:{'Content-Type':'text/plain'}});
  };
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(kind==='data'||kind==='image'){
      // Stale-while-revalidate: catalogue, seeds and bottle photos render
      // from cache on repeat visits; the network refresh lands behind.
      const stored=await cache.match(request);
      const network=(async()=>{const response=await fetch(request);await store(cache,response);return response;})();
      if(stored){event.waitUntil?.(network.catch(()=>{}));return stored;}
      try{return await network;}catch{return offline(cache);}
    }
    // Navigation and code stay network-first so a deploy is never mixed
    // with stale code. The cache write no longer blocks the response:
    // it used to delay every asset by its own cache.put.
    try{
      const response=await fetch(request);
      if(await authenticationGate(response,kind)){await purge();return response;}
      event.waitUntil?.(store(cache,response.clone()).catch(()=>{}));
      return response;
    }catch{return offline(cache);}
  })());
});
