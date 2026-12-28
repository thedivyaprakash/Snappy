const CACHE='snappy-shell-v3';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/manifest.webmanifest','/icon-192.png','/icon-512.png','/icon-maskable-512.png','/snappy-logo.webp'])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/')||r.headers.has('range'))return;
 if(r.mode==='navigate'){e.respondWith(fetch(r).then(res=>{if(res.ok)caches.open(CACHE).then(c=>c.put('/',res.clone()));return res}).catch(()=>caches.match('/')));return}
 if(u.pathname.startsWith('/assets/')||u.pathname.startsWith('/icon-')||u.pathname==='/snappy-logo.webp')e.respondWith(caches.match(r).then(res=>res||fetch(r).then(res=>{if(res.ok)caches.open(CACHE).then(c=>c.put(r,res.clone()));return res})));
});
