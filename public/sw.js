/* Only the public application shell is cached. Never cache routing or map tiles. */
const CACHE='velunivo-shell-__BUILD__';
function shell(url) {return url.origin===self.location.origin && (/^\/(?:_expo\/static|assets|pwa)\//.test(url.pathname) || url.pathname==='/maplibre-gl-worker.mjs' || url.pathname==='/manifest.webmanifest' || url.pathname==='/favicon.ico' || url.pathname==='/about.css' || url.pathname==='/about-entry.js');}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE),response=await fetch('/index.html',{cache:'reload'});
 if(!response.ok)throw new Error('App shell unavailable');await cache.put('/index.html',response.clone());
 const html=await response.text(),urls=[...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(m=>new URL(m[1],self.location.origin)).filter(shell);
 const files=[...new Set([...urls.map(url=>url.pathname+url.search),/* EXPO_CHUNKS */'/maplibre-gl-worker.mjs'])];
 // Reuse immutable assets already fetched by the browser. Do not activate a
 // mixed/incomplete shell, including a 200 HTML fallback for a missing chunk.
 const storeNext=async()=>{
  while(files.length){
   const path=files.shift(),hashed=path.startsWith('/_expo/static/');
   const r=await fetch(path,{cache:hashed?'default':'reload'});
   if(!r.ok||/text\/html/i.test(r.headers.get('Content-Type')||''))throw new Error('App asset unavailable');
   await cache.put(path,r);
  }
 };
 await Promise.all(Array.from({length:4},storeNext));
 await cache.addAll([/* EXPO_ICON_FONTS */'/manifest.webmanifest','/pwa/icon-192.png','/pwa/icon-512.png','/pwa/apple-touch-icon.png','/about.html','/about.css?v=__BUILD__','/about-entry.js?v=__BUILD__','/pwa/logo-apple.svg','/pwa/logo-android.svg','/pwa/logo-github.svg','/pwa/alt-source.png','/pwa/obtainium.png']);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('velunivo-shell-') && key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE_UPDATE')self.skipWaiting();});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);if(req.method!=='GET' || url.origin!==self.location.origin)return;
 if(url.pathname.startsWith('/api/account/')||url.pathname.startsWith('/api/releases/'))return;
 if(req.mode==='navigate'){const key=url.pathname==='/about.html'?'/about.html':'/index.html';event.respondWith((async()=>{try {const r=await fetch(req);if(r.ok&&key==='/about.html')await (await caches.open(CACHE)).put(key,r.clone());return r;}catch{return await (await caches.open(CACHE)).match(key) || Response.error();}})());return;}
 if(shell(url))event.respondWith((async()=>{const cache=await caches.open(CACHE),stored=await cache.match(req);if(stored)return stored;const r=await fetch(req);if(r.ok&&!/text\/html/i.test(r.headers.get('Content-Type')||''))await cache.put(req,r.clone());return r;})());
});
