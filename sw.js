/* Scope-local static cache. Local workspace data is never in this cache. */
const VERSION = 'metron-activity-20261218-1';
const SCOPE = new URL(self.registration.scope);
const CACHE = VERSION + ':' + SCOPE.pathname;
const ASSETS = ['./static/scenery.css','./static/backup.css','./static/backup-crypto.js','./static/backup-ui.js','./static/pace-core.js','./static/goal-labels.js','./static/work-insights.js','./static/week-plan.js','./static/pace.js','./static/pace.css','./','./index.html','./static/workspace.css','./static/account-app.css','./static/metron.css','./static/planner.css','./static/clarity.css','./static/local.js','./static/cloud.js','./static/metron-core.js','./static/planner-engine.js','./static/planner-ui.js','./static/workspace.js','./static/metron.js','./static/clarity.js','./static/pwa.js','./static/favicon.svg','./static/icon-192.png','./static/icon-512.png','./manifest.webmanifest','./privacy.html','./static/firebase-config.js','./static/friends-core.js','./static/friends.js','./static/friends-ui.js','./static/friends.css','./static/quick-plan-core.js','./static/quick-plan.js','./static/quick-plan.css','./static/completion-feedback.js','./static/completion-feedback.css','./static/break-controls.js','./static/break-controls.css','./static/break-time-core.js','./static/focus-return.js','./static/focus-return.css','./static/daily-goals.js','./static/daily-goals.css','./static/activity-core.js','./static/activity.js','./static/activity.css'];
const SCENERY = ['lake','dawn','forest','dusk','night'].map(name=>'./static/scenery/'+name+'.webp');
const paths = new Set([...ASSETS,...SCENERY].map(p => new URL(p, SCOPE).pathname));
self.addEventListener('install', event => event.waitUntil((async () => {
 const cache = await caches.open(CACHE);
 await cache.addAll(ASSETS.map(p => new Request(new URL(p, SCOPE), {cache:'reload'})));
 // Missing decorative assets must never block the timer's offline installation.
 await Promise.allSettled(['./static/metron-logo.jpeg',...SCENERY].map(path=>
  cache.add(new Request(new URL(path, SCOPE), {cache:'reload'}))));
 await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
 const keys = await caches.keys();
 await Promise.all(keys.filter(k => (k.startsWith('metron-clarity-') || k.startsWith('metron-activity-')) && k.endsWith(':' + SCOPE.pathname) && k !== CACHE).map(k => caches.delete(k)));
 // Do not delete another app's caches or browser/local-storage records.
 await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
 const req = event.request, url = new URL(req.url);
 if (req.method !== 'GET' || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
 event.respondWith((async () => {
  const cache = await caches.open(CACHE);
  const key = paths.has(url.pathname) ? new Request(url.origin + url.pathname) : req;
  const saved = await cache.match(key); if (saved) return saved;
  try {
   const response = await fetch(req);
   if (response.ok && (paths.has(url.pathname) || /\.(png|jpeg|jpg|svg)$/.test(url.pathname))) await cache.put(key, response.clone());
   return response;
  } catch (error) {
   if (req.mode === 'navigate') { const shell = await cache.match(new URL('./index.html', SCOPE).href); if (shell) return shell; }
   throw error;
  }
 })());
});
