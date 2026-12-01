'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, GitMerge, ListPlus, Tags, Trash2, UserRound, X, Globe } from 'lucide-react';
import { MergeDialog } from '@/components/merge-dialog';
import { AddToSetlist } from '@/components/add-to-setlist';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TagPicker } from '@/components/tag-picker';
import { bulkEditSongs, bulkDeleteSongs } from '@/app/songs/actions';
import { cn } from '@/lib/utils';

// Edicion masiva (homelab). Cada panel arma un `input` para bulkEditSongs; nada se aplica hasta
// apretar "Apply", y el boton dice cuantas canciones toca.

const PANELS = [
  { id: 'tags', label: 'Tags', icon: Tags },
  { id: 'artist', label: 'Artist', icon: UserRound },
  { id: 'details', label: 'Country · language · year', icon: Globe },
  { id: 'date', label: 'Date added', icon: CalendarDays },
];

export function BulkBar({ ids, allTags, total = 0, onAll = null, onClear = null, onDone, onCancel }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [panel, setPanel] = useState(null);
  const [message, setMessage] = useState(null);

  const [mode, setMode] = useState('add');
  const [tags, setTags] = useState([]);
  const [artist, setArtist] = useState('');
  const [country, setCountry] = useState('');
  const [language, setLanguage] = useState('');
  const [year, setYear] = useState('');
  const [fields, setFields] = useState({ country: false, language: false, year: false });
  const [date, setDate] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [merging, setMerging] = useState(false);
  const [listing, setListing] = useState(false);

  const n = ids.length;
  const songs = `${n} song${n === 1 ? '' : 's'}`;

  const build = () => {
    if (panel === 'tags') {
      if (tags.length === 0) return null;
      return mode === 'add' ? { addTags: tags } : mode === 'remove' ? { removeTags: tags } : { setTags: tags };
    }
    if (panel === 'artist') return artist.trim() ? { artist } : null;
    if (panel === 'details') {
      const input = {};
      if (fields.country) input.country = country;
      if (fields.language) input.language = language;
      if (fields.year) input.year = year;
      return Object.keys(input).length ? input : null;
    }
    if (panel === 'date' && date) {
      const t = new Date(`${date}T12:00:00`).getTime();
      return Number.isFinite(t) ? { createdAt: t } : null;
    }
    return null;
  };
  const input = build();

  const run = (action) =>
    start(async () => {
      const result = await action();
      if (result?.error) return setMessage(result.error);
      setMessage(null);
      setPanel(null);
      setTags([]);
      router.refresh();
      onDone(result.count);
    });

  const apply = () => input && run(() => bulkEditSongs(ids, input));
  const remove = () => run(() => bulkDeleteSongs(ids));

  return (
    <div role="region" aria-label="Bulk edit" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 p-3 shadow-lg backdrop-blur">
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="icon" className="size-10" onClick={onCancel} aria-label="Cancel selection">
            <X className="size-5" />
          </Button>
          <span className="text-sm font-medium tabular-nums">{n} selected</span>
          {onAll && onClear ? (
            <Button type="button" variant="ghost" size="sm" className="h-9 rounded-lg px-2 text-xs" onClick={n === total ? onClear : onAll}>
              {n === total ? 'Clear' : `All ${total}`}
            </Button>
          ) : null}
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            {PANELS.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={panel === id ? 'default' : 'outline'}
                className="h-9 rounded-lg"
                disabled={n === 0}
                onClick={() => { setPanel(panel === id ? null : id); setConfirmDelete(false); setMessage(null); }}
                title={label}
                aria-label={label}
              >
                <Icon className="size-4" />
              </Button>
            ))}
            <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" disabled={n === 0} onClick={() => setListing(true)} aria-label="Add to setlist" title="Add to a setlist">
              <ListPlus className="size-4" />
            </Button>
            {n >= 2 && n <= 30 ? (
              <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" onClick={() => setMerging(true)} aria-label="Merge" title={`Merge these ${n} songs`}>
                <GitMerge className="size-4" />
              </Button>
            ) : null}
            <Button type="button" size="sm" variant={confirmDelete ? 'destructive' : 'outline'} className="h-9 rounded-lg" disabled={n === 0} onClick={() => { setPanel(null); setConfirmDelete(true); }} aria-label="Delete" title="Delete">
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>

        {panel === 'tags' ? (
          <div className="space-y-2">
            <div role="radiogroup" className="flex gap-1.5 text-sm">
              {[['add', 'Add'], ['remove', 'Remove'], ['set', 'Replace all']].map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
                  className={cn('h-8 rounded-full px-3 ring-1 ring-inset', mode === value ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border')}>
                  {label}
                </button>
              ))}
            </div>
            <TagPicker selected={tags} options={allTags} onChange={setTags} />
          </div>
        ) : null}

        {panel === 'artist' ? (
          <Input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist for every selected song" maxLength={120} className="h-10 rounded-lg" />
        ) : null}

        {panel === 'details' ? (
          <div className="grid grid-cols-3 gap-2 text-sm">
            {[['country', 'Country (AR)', country, setCountry, 2], ['language', 'Language (es)', language, setLanguage, 3], ['year', 'Year', year, setYear, 4]].map(([key, label, value, set, max]) => (
              <label key={key} className="space-y-1">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" checked={fields[key]} onChange={(e) => setFields({ ...fields, [key]: e.target.checked })} />
                  Change {key}
                </span>
                <Input value={value} onChange={(e) => { set(e.target.value); setFields({ ...fields, [key]: true }); }} placeholder={label} maxLength={max} className="h-10 rounded-lg" />
              </label>
            ))}
            <p className="col-span-3 text-xs text-muted-foreground">A ticked field left empty clears that value.</p>
          </div>
        ) : null}

        {panel === 'date' ? (
          <div className="flex items-center gap-2">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 max-w-48 rounded-lg" />
            <span className="text-xs text-muted-foreground">“Recently added” sorts by this date.</span>
          </div>
        ) : null}

        {panel ? (
          <div className="flex items-center gap-2">
            <Button type="button" className="h-10 rounded-lg" disabled={!input || pending} onClick={apply}>
              {pending ? 'Applying…' : `Apply to ${songs}`}
            </Button>
          </div>
        ) : null}

        {confirmDelete ? (
          <div className="flex items-center gap-2">
            <Button type="button" variant="destructive" className="h-10 rounded-lg" disabled={pending} onClick={remove}>
              {pending ? 'Deleting…' : `Move ${songs} to the trash`}
            </Button>
            <Button type="button" variant="ghost" className="h-10 rounded-lg" onClick={() => setConfirmDelete(false)}>Keep them</Button>
          </div>
        ) : null}

        {message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null}
      </div>
      {listing ? <AddToSetlist songIds={ids} onClose={() => setListing(false)} onDone={() => onDone(n)} /> : null}
      {merging ? <MergeDialog ids={ids} onClose={() => setMerging(false)} onDone={() => { setMerging(false); onDone(n); }} /> : null}
    </div>
  );
}
