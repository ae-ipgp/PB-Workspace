// Offline mode. Online visits always get the newest files; the cache is only the fallback.
// Bump CACHE whenever the list of files changes (tests check that every module is listed).
const CACHE = 'pb-workspace-shell-v4.10.0';
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/dist/umd/supabase.js';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon.svg', './icons/favicon-32.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './css/splash.css', './css/base.css', './css/components.css', './css/pages.css', './css/polish.css',
  './js/splash.js', './js/ui/celebrate.js', './js/ui/finish.js', './js/main.js', './js/config.js', './js/store.js',
  './js/core/dates.js', './js/core/html.js', './js/core/ics.js', './js/core/keys.js',
  './js/core/model.js', './js/core/reminders.js', './js/core/results.js', './js/core/sync-core.js',
  './js/i18n/index.js', './js/i18n/ms.js', './js/i18n/en.js',
  './js/services/backup.js', './js/services/drive.js', './js/services/files.js', './js/services/notify.js', './js/services/refresh.js', './js/services/sync.js',
  './js/ui/account.js', './js/ui/components.js', './js/ui/focus.js', './js/ui/forms.js', './js/ui/icons.js',
  './js/ui/modal.js', './js/ui/palette.js', './js/ui/router.js', './js/ui/terms.js', './js/ui/toast.js',
  './js/views/calendar.js', './js/views/courses.js', './js/views/dashboard.js', './js/views/documents.js',
  './js/views/exams.js', './js/views/results.js', './js/views/semesters.js', './js/views/settings.js', './js/views/tasks.js'
];

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })));
  await cache.add(new Request(CDN, { mode: 'cors' })).catch(() => {});
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(n => n.startsWith('pb-workspace-') && n !== CACHE).map(n => caches.delete(n)));
  await self.clients.claim();
})()));

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreSearch: true })
      || (request.mode === 'navigate' ? await cache.match('./index.html') : null);
    if (saved) return saved;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request.url);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request.url, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // Only the app's own files and the one pinned library; never account or Drive traffic.
  if (request.url === CDN) event.respondWith(cacheFirst(request));
  else {
    const url = new URL(request.url);
    // /api/ answers belong to your account and are never cached.
    if (url.origin === self.location.origin && !url.pathname.startsWith('/api/')) event.respondWith(networkFirst(request));
  }
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open) return open.focus();
    return self.clients.openWindow('./');
  })());
});
