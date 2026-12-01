// The offline reader is a page plus the script and style files it needs. The service worker saves
// them when it installs; this makes sure they are all really there, and fetches what is missing.

const PAGES = ['/offline', '/offline/setlists', '/offline/songs'];
// Every build file a page names, whether in a tag or inside the escaped data of its scripts.
const ASSET = /\/_next\/static\/[A-Za-z0-9_\-./~%]+?\.(?:js|css|woff2?)/g;

async function cacheFor() {
  const names = (await caches.keys()).filter((n) => /^chordy-v\d+$/.test(n)).sort((a, b) => Number(a.slice(8)) - Number(b.slice(8)));
  return caches.open(names.at(-1) ?? 'chordy-v5');
}

async function assetsIn(cache, text, found) {
  for (const url of text.match(ASSET) ?? []) found.add(url);
  return found;
}

/** What is saved for the songs reader: the page, and how many of its files are missing. */
export async function readerStatus() {
  try {
    const cache = await cacheFor();
    const page = await cache.match('/offline/songs');
    if (!page) return { page: false, total: 0, missing: 0 };
    const found = await assetsIn(cache, await page.clone().text(), new Set());
    // Style files name their fonts.
    for (const url of [...found].filter((u) => u.endsWith('.css'))) {
      const css = await cache.match(url);
      if (css) await assetsIn(cache, await css.clone().text(), found);
    }
    let missing = 0;
    for (const url of found) if (!(await cache.match(url))) missing += 1;
    return { page: true, total: found.size, missing };
  } catch {
    return { page: false, total: 0, missing: 0 };
  }
}

/** Saves the offline pages and every file they name. Needs the connection. */
export async function ensureReaderCached() {
  const cache = await cacheFor();
  const found = new Set();
  for (const path of PAGES) {
    try {
      const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok || response.redirected) continue;
      await cache.put(path, response.clone());
      await assetsIn(cache, await response.text(), found);
    } catch {
      // That page stays as it was.
    }
  }
  const queue = [...found];
  for (let i = 0; i < queue.length; i += 1) {
    const url = queue[i];
    let hit = await cache.match(url);
    if (!hit) {
      try {
        const response = await fetch(url, { credentials: 'same-origin' });
        if (response.ok) { await cache.put(url, response.clone()); hit = response; }
      } catch {
        // Tried again next time.
      }
    }
    if (hit && url.endsWith('.css')) {
      for (const more of (await hit.clone().text()).match(ASSET) ?? []) if (!found.has(more)) { found.add(more); queue.push(more); }
    }
  }
  return readerStatus();
}
