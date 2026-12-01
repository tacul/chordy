// Named after the release
const CACHE = 'chordy-v5';

// Bare paths only. Next serves its own icon conventions under a content hash, so `/icon.svg`
// and `/apple-icon.png` would never be read back at the URL the page asks for.
const PRECACHE = [
  '/offline',
  '/offline/setlists',
  '/offline/songs',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

async function precache() {
  const cache = await caches.open(CACHE);
  // One missing entry must not abandon the whole install, so each is added on its own.
  await Promise.allSettled(PRECACHE.map((path) => cache.add(path)));

  // An unstyled offline page is barely better than the browser's error, and its CSS and JS are
  // only in the cache if some other visited page happened to share them. Take the asset list
  // from the markup just stored rather than guessing at build hashes.
  const assets = new Set();
  for (const path of ['/offline', '/offline/setlists', '/offline/songs']) {
    const page = await cache.match(path);
    if (!page) continue;
    // Build files named in a tag or inside the escaped data of the page's scripts, and the fonts its styles name.
    for (const m of (await page.text()).matchAll(/\/_next\/static\/[A-Za-z0-9_\-./~%]+?\.(?:js|css|woff2?)/g)) assets.add(m[0]);
  }
  if (assets.size === 0) return;
  await Promise.allSettled([...assets].map((path) => cache.add(path)));
  // The fonts the style files name.
  const fonts = new Set();
  for (const path of assets) {
    if (!path.endsWith('.css')) continue;
    const css = await cache.match(path);
    if (css) for (const m of (await css.text()).matchAll(/\/_next\/static\/[A-Za-z0-9_\-./~%]+?\.woff2?/g)) fonts.add(m[0]);
  }
  await Promise.allSettled([...fonts].map((path) => cache.add(path)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// Content-hashed, so a cached copy can never be out of date.
const isHashed = (pathname) => pathname.startsWith('/_next/static/');

// Same address whatever is inside: the icons, the manifest, the favicon, the offline page. These
// come from the network whenever there is one, so a new icon reaches phones on their next visit;
// the cached copy is only for when there is no connection.
const isNamed = (pathname) => pathname.startsWith('/icons/') || PRECACHE.includes(pathname);

const keep = (event, request, response) => {
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
  }
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Pages and RSC payloads are never cached: each one is somebody's signed-in view of their own
  // songs. Offline gets the fallback page rather than a stale or foreign sheet.
  if (request.mode === 'navigate') {
    // The offline readers are themselves the pages to show when there is no network; any other page
    // opens the songs kept on the device (its address, /songs/123, tells the reader which one).
    const own = url.pathname === '/offline/setlists' || url.pathname === '/offline/songs';
    const fallback = own ? request : '/offline/songs';
    // A network that does not answer (a tablet on Wi-Fi with no way to the server) hangs for a long time
    // rather than failing: give it a few seconds, then open the copy on the device. With no connection
    // at all, go straight there.
    // Nothing saved at all: say so, rather than the browser's own error page.
    const NOTHING = () => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font:16px system-ui;margin:2rem;max-width:30rem"><h1>Chordy+ is offline</h1><p>The songs are not saved on this device yet. Open Chordy+ once with a connection (Settings → Offline), then it will open with no connection.</p><p><a href="/">Try again</a></p>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    const offline = () => caches.match(fallback).then((hit) => hit ?? caches.match('/offline')).then((hit) => hit ?? NOTHING());
    if (self.navigator && self.navigator.onLine === false) {
      event.respondWith(offline());
    } else {
      const slow = new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), own ? 15000 : 3500));
      event.respondWith(Promise.race([fetch(request), slow]).catch(offline));
    }
    return;
  }

  if (isHashed(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((response) => keep(event, request, response))));
    return;
  }

  if (isNamed(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => keep(event, request, response))
        .catch(() => caches.match(request)),
    );
  }
});
