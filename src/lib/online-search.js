// Where a song that is not in the library might be: the big chord sites, asked the way their own
// search boxes ask them, with an honest user agent. Nothing here gets around a block: a site that
// does not answer simply does not appear.
const UA = 'chordy-import/1.0';
const TIMEOUT = 9000;

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', uuml: 'ü', iquest: '¿', iexcl: '¡' };
const decode = (s) =>
  String(s ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n] ?? m)
    .trim();

async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'es,en;q=0.8' }, signal: AbortSignal.timeout(TIMEOUT), cache: 'no-store' });
  if (res.status === 404) return ''; // some sites answer "no results" with a 404
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// How well a hit answers the query: the share of its words found in the artist and title.
// The same, for the title alone: a song named like the query beats one whose artist is.
function titleRelevance(query, hit) {
  const words = fold(query).split(' ').filter(Boolean);
  const title = ` ${fold(hit.title)} `;
  return words.length ? words.filter((w) => title.includes(` ${w}`)).length / words.length : 0;
}

function relevance(query, hit) {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const haystack = ` ${fold(`${hit.artist} ${hit.title}`)} `;
  return words.filter((w) => haystack.includes(` ${w}`)).length / words.length;
}

async function cifraClub(query) {
  const text = await get(`https://solr.sscdn.co/cifraclub/?q=${encodeURIComponent(query)}&wt=json&rows=10`);
  const docs = JSON.parse(text || '{}')?.response?.docs ?? [];
  return docs
    .filter((d) => d.url && d.dns && d.txt)
    .map((d) => ({ title: decode(d.txt), artist: decode(d.art), url: `https://www.cifraclub.com/${d.dns}/${d.url}/`, detail: 'Chords' }));
}

async function ultimateGuitar(query) {
  const html = await get(`https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(query)}`);
  const store = /class="js-store" data-content="([^"]+)"/.exec(html);
  if (!store) return [];
  const data = JSON.parse(decode(store[1]));
  const results = data?.store?.page?.data?.results ?? [];
  return results
    .filter((r) => r.tab_url && /^https:\/\/[a-z]+\.ultimate-guitar\.com\/tab\//.test(r.tab_url) && /^chords$/i.test(r.type ?? ''))
    .sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))
    .map((r) => ({
      title: decode(r.song_name),
      artist: decode(r.artist_name),
      url: r.tab_url.replace(/^https:\/\/[a-z]+\./, 'https://tabs.'),
      detail: [r.version > 1 ? `version ${r.version}` : null, r.rating ? `${Number(r.rating).toFixed(1)}★` : null, r.votes ? `${r.votes} votes` : null].filter(Boolean).join(' · '),
    }));
}

async function laCuerda(query) {
  const html = await get(`https://acordes.lacuerda.net/busca.php?exp=${encodeURIComponent(query)}&canc=0&ord=1&ini=0`);
  const hds = /hds=\[([^\]]*)\]/.exec(html)?.[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
  const fns = /fns=\[([^\]]*)\]/.exec(html)?.[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
  if (!hds || !fns) return [];
  const table = html.slice(html.indexOf('<table id=s_main'));
  const rows = [];
  for (const row of table.split(/<tr>/i).slice(1)) {
    const head = /<a href="\/([^"/]*)\/">([^<]*)<\/a>/i.exec(row);
    for (const [, n, title] of row.matchAll(/<li id='r(\d+)'[^>]*><a[^>]*>([^<]*)<\/a>/gi)) rows.push({ n: Number(n), title: decode(title), artist: decode(head?.[2]), slug: head?.[1] });
  }
  // The page indexes its lists from the start or from the end, depending on how it was ordered:
  // the one that lands on each row's own artist is the right one.
  const last = hds.length - 1;
  const agree = (index) => rows.filter((r) => hds[index(r.n)] === r.slug).length;
  const at = agree((n) => last - n) > agree((n) => n) ? (n) => last - n : (n) => n;
  return rows
    // Both lists answer for the same index, so a row whose artist is not where it points is dropped.
    .filter((r) => r.slug && hds[at(r.n)] === r.slug && fns[at(r.n)])
    .map((r) => ({ title: r.title, artist: r.artist, url: `https://acordes.lacuerda.net/${r.slug}/${fns[at(r.n)]}.shtml`, detail: 'Chords' }));
}

export const PROVIDERS = [
  { id: 'cifraclub', name: 'Cifra Club', search: cifraClub },
  { id: 'ultimate-guitar', name: 'Ultimate Guitar', search: ultimateGuitar },
  { id: 'lacuerda', name: 'La Cuerda', search: laCuerda },
];

/** Each site's best few answers to `query`, best first; a site that fails is listed in `failed`. */
export async function searchProviders(query, perSite = 20) {
  const q = String(query ?? '').trim().slice(0, 100);
  const settled = await Promise.allSettled(PROVIDERS.map((p) => p.search(q)));
  const results = [];
  const failed = [];
  settled.forEach((outcome, index) => {
    const provider = PROVIDERS[index];
    if (outcome.status !== 'fulfilled') {
      failed.push(provider.name);
      return;
    }
    outcome.value
      .map((hit, order) => ({ ...hit, provider: provider.id, providerName: provider.name, score: relevance(q, hit), inTitle: titleRelevance(q, hit), order }))
      // Sites search loosely: keep what shares more than half the words, in the site's own order
      // among equals.
      .filter((hit) => hit.score > 0.5)
      .sort((a, b) => b.score - a.score || b.inTitle - a.inTitle || a.order - b.order)
      .slice(0, perSite)
      .forEach((hit) => results.push({ provider: hit.provider, providerName: hit.providerName, title: hit.title, artist: hit.artist, url: hit.url, detail: hit.detail }));
  });
  return { results, failed };
}
