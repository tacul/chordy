'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SheetView } from '@/components/sheet-view';
import { transposeName } from '@/lib/chords/parse';

const SIZES = [0.8125, 0.9375, 1.0625, 1.1875];

/**
 * The setlist on paper: an index, then each song on its own page with the key and capo it has in
 * this setlist. "Print" opens the browser's print dialog, which is also where "Save as PDF" is.
 */
export function PrintSetlist({ setlist }) {
  const [size, setSize] = useState(1);
  const [chords, setChords] = useState(true);
  const [index, setIndex] = useState(true);

  const label = (item) => [
    item.songKey ? `Key ${transposeName(item.songKey, item.transpose)}` : null,
    item.capo ? `Capo ${item.capo}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-5 print:max-w-none print:p-0">
      <div className="no-print space-y-3">
        <Link href={`/setlists/${setlist.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{setlist.name}</Link>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Button type="button" className="h-10 rounded-xl" onClick={() => window.print()}><Printer className="size-4" />Print / Save as PDF</Button>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={index} onChange={(e) => setIndex(e.target.checked)} />Index page</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={chords} onChange={(e) => setChords(e.target.checked)} />Chords</label>
          <span className="inline-flex items-center gap-1.5">Text size
            {SIZES.map((s, i) => (
              <button key={s} type="button" aria-pressed={size === i} onClick={() => setSize(i)} className={`h-8 w-8 rounded-lg ring-1 ring-inset ${size === i ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border'}`}>{'ABCD'[i]}</button>
            ))}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">In the print dialog choose “Save as PDF” as the destination to get a file. Each song starts on a new page.</p>
      </div>

      {index ? (
        <section className="space-y-3 print:break-after-page">
          <h1 className="text-[1.75rem] font-bold tracking-tight">{setlist.name}</h1>
          <ol className="space-y-1">
            {setlist.items.map((item, i) => (
              <li key={item.id} className="flex items-baseline gap-3 border-b border-border py-1">
                <span className="w-6 text-right text-muted-foreground tabular-nums">{i + 1}</span>
                <span className="flex-1 font-medium">{item.title}<span className="font-normal text-muted-foreground">{item.artist && item.artist !== 'Unknown' ? ` · ${item.artist}` : ''}</span></span>
                <span className="text-sm text-muted-foreground">{label(item)}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {setlist.items.map((item, i) => (
        <section key={item.id} className={i < setlist.items.length - 1 ? 'print:break-after-page' : ''}>
          <header className="mb-3 border-b border-border pb-2">
            <h2 className="text-2xl font-bold tracking-tight">{item.title}</h2>
            <p className="text-sm text-muted-foreground">{[item.artist && item.artist !== 'Unknown' ? item.artist : null, label(item), item.note].filter(Boolean).join(' · ')}</p>
          </header>
          <SheetView body={item.body} transpose={item.transpose} showChords={chords} fontSize={SIZES[size]} onChord={() => {}} />
        </section>
      ))}
    </div>
  );
}
