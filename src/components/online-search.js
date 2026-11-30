'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ExternalLink, Globe, LoaderCircle, Plus } from 'lucide-react';
import { searchOnlineAction } from '@/app/songs/online-actions';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// How many of a site's answers show before "Show more".
const VISIBLE = 5;

// The importer cleans the sheet the same way as any import: sections, chords, the key, the capo.
async function importFrom(url) {
  const form = new FormData();
  form.set('mode', 'save');
  form.set('url', url);
  const res = await fetch('/api/import', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error || `Error ${res.status}`);
  const song = data.songs?.[0];
  if (!song) throw new Error(data.skipped?.[0]?.reason || 'No chord sheet found on that page.');
  const id = song.savedId || song.existing;
  if (!id) throw new Error('The sheet was read but not saved.');
  return { id, existing: song.action !== 'importar', warnings: song.warnings ?? [] };
}

function Hit({ hit, state, onAdd }) {
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{hit.title}</span>
        <span className="block truncate text-sm text-muted-foreground">
          {[hit.artist, hit.detail].filter(Boolean).join(' · ')}
        </span>
        {state?.status === 'error' ? <span className="block text-xs text-destructive">{state.message}</span> : null}
        {state?.status === 'done' && state.warnings?.length ? (
          <span className="block text-xs text-muted-foreground">Check the sheet: {state.warnings[0]}</span>
        ) : null}
      </span>
      <a
        href={hit.url}
        target="_blank"
        rel="noreferrer noopener"
        title={`View on ${hit.providerName}`}
        aria-label={`View ${hit.title} on ${hit.providerName}`}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <ExternalLink className="size-4" />
      </a>
      {state?.status === 'done' ? (
        <Button asChild variant="outline" size="sm" className="h-9 shrink-0 rounded-lg">
          <Link href={`/songs/${state.id}`}>
            <Check className="size-4 text-brand" />
            {state.existing ? 'Already in library' : 'Added · Open'}
          </Link>
        </Button>
      ) : (
        <Button type="button" size="sm" className="h-9 shrink-0 rounded-lg" disabled={state?.status === 'adding'} onClick={onAdd}>
          {state?.status === 'adding' ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
          {state?.status === 'adding' ? 'Adding…' : state?.status === 'error' ? 'Retry' : 'Add'}
        </Button>
      )}
    </li>
  );
}

/**
 * For a song the library does not have: the chord sites that do, with a button to add the one you
 * pick on the spot. `auto` searches as soon as the query settles (nothing local matched);
 * otherwise it waits for the button.
 */
export function OnlineSearch({ query, auto }) {
  const router = useRouter();
  const q = query.trim();
  const [asked, setAsked] = useState(null);
  const [found, setFound] = useState({ q: '', results: [], failed: [] });
  const [adding, setAdding] = useState({});
  const [expanded, setExpanded] = useState(() => new Set());
  // Once the answer is on screen it stays, even after adding a song makes the library match.
  const wanted = q.length >= 3 && (auto || asked === q || found.q === q);

  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    const timer = setTimeout(
      () =>
        searchOnlineAction(q)
          .then((answer) => live && setFound({ q, ...answer }))
          .catch(() => live && setFound({ q, results: [], failed: ['all'] })),
      auto ? 700 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wanted, q, auto]);

  const add = async (hit) => {
    setAdding((s) => ({ ...s, [hit.url]: { status: 'adding' } }));
    try {
      const done = await importFrom(hit.url);
      setAdding((s) => ({ ...s, [hit.url]: { status: 'done', ...done } }));
      router.refresh();
    } catch (e) {
      setAdding((s) => ({ ...s, [hit.url]: { status: 'error', message: e.message } }));
    }
  };

  if (q.length < 3) return null;
  if (!wanted) {
    return (
      <div className="text-center">
        <Button type="button" variant="ghost" className="h-10 rounded-xl text-muted-foreground" onClick={() => setAsked(q)}>
          <Globe className="size-4" />
          Not here? Search for “{q}” online
        </Button>
      </div>
    );
  }

  const ready = found.q === q;
  const sites = [...new Set(found.results.map((r) => r.provider))].map((id) => ({ id, name: found.results.find((r) => r.provider === id).providerName }));

  return (
    <section aria-label="Found online" className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Globe className="size-4" />
        Not in your library — found online
      </h2>
      {!ready ? (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-border px-3 py-6 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Searching Cifra Club, Ultimate Guitar and La Cuerda…
        </p>
      ) : found.results.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
          Nothing found online for “{q}”{found.failed.length ? ` (no answer from ${found.failed.join(', ')})` : ''}.
        </p>
      ) : (
        <div className="space-y-3">
          {sites.map((site) => (
            <div key={site.id}>
              <h3 className="mb-1 px-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">{site.name}</h3>
              <ul className={cn('divide-y divide-border overflow-hidden rounded-xl border border-border bg-card')}>
                {found.results
                  .filter((hit) => hit.provider === site.id)
                  .slice(0, expanded.has(site.id) ? undefined : VISIBLE)
                  .map((hit) => (
                    <Hit key={hit.url} hit={hit} state={adding[hit.url]} onAdd={() => add(hit)} />
                  ))}
              </ul>
              {!expanded.has(site.id) && found.results.filter((hit) => hit.provider === site.id).length > VISIBLE ? (
                <Button type="button" variant="ghost" size="sm" className="mt-1 h-8 rounded-lg text-muted-foreground" onClick={() => setExpanded((s) => new Set(s).add(site.id))}>
                  Show {found.results.filter((hit) => hit.provider === site.id).length - VISIBLE} more from {site.name}
                </Button>
              ) : null}
            </div>
          ))}
          {found.failed.length ? <p className="text-xs text-muted-foreground">No answer from {found.failed.join(', ')}.</p> : null}
        </div>
      )}
    </section>
  );
}
