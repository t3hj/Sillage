// Cache kinds decide the service worker strategy:
//   navigation / asset (code, styles, icons) — network-first, so a deploy
//     is never mixed with stale code; cache is the offline fallback.
//   data (catalogue and seed JSON) / image — stale-while-revalidate, so
//     repeat visits render from cache immediately and refresh behind the
//     scenes. Catalogue files are versioned and merged by id, so serving
//     the previous copy for one visit is safe.
//   bypass — never intercepted (APIs, auth, other origins, writes).
const DATA_FILES = [
  'catalogue-index.json', 'catalogue-details.json', 'catalogue-all.json',
  'catalogue.json', 'catalogue-extra.json', 'catalogue-scento.json',
  'collection.json', 'wearing.json', 'wishlist.json', 'photos.json', 'photos-index.json',
];
export function cacheKind(request,scope) {
  const base=new URL(scope),url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return 'bypass';
  const path=url.pathname.slice(base.pathname.length);
  if(/^(api(?:\/|$)|signin-with-chatgpt|signout-with-chatgpt|callback)/.test(path))return 'bypass';
  if(request.mode==='navigate')return 'navigation';
  if(path.startsWith('assets/bottles/'))return 'image';
  if(DATA_FILES.includes(path))return 'data';
  if(/^[a-z0-9-]+\.(mjs|js|css|svg|webmanifest)$/.test(path)||['app-icon-192.png','app-icon-512.png'].includes(path))return 'asset';
  return 'bypass';
}
export async function cacheable(response,kind){
  if(!response.ok||response.redirected)return false;
  const type=response.headers.get('Content-Type')||'';
  if(kind==='navigation')return type.includes('text/html')&&(await response.clone().text()).includes('data-sillage-app');
  if(kind==='image')return type.startsWith('image/');
  return !type.includes('text/html')&&/javascript|json|css|image\/|manifest/.test(type);
}
export async function authenticationGate(response,kind){
  if(response.status===401||response.status===403)return true;
  return kind==='navigation'&&response.ok&&(response.headers.get('Content-Type')||'').includes('text/html')&&!(await response.clone().text()).includes('data-sillage-app');
}
