import { ChevronDown, ChevronUp } from 'lucide-react';
import { BackLink } from '@/components/back-link';
import { SongActions } from '@/components/song-actions';
import { TagPills } from '@/components/tag-pills';
import { ArtistLink } from '@/components/artist-link';
import { transposeName } from '@/lib/chords/parse';
import { useAccidental } from '@/components/notation-context';

/**
 * What a song is, and how it will be played, set before you start. Who and what at the top; what
 * you can do to the song in the middle; and along the bottom the settings you touch once — the
 * key and the metronome, then how the sheet reads. Paper gets the title and a line of facts,
 * without the controls.
 *
 * The controls are the sheet's own, so the card and the sheet never disagree.
 */
export function SongCard({
  song,
  transpose,
  tempo,
  transposeControl,
  metronomeControl,
  sizeControl,
  // Collapsed: one line with the title and the artist. `onToggle` shows the chevron that flips it.
  compact = false,
  onToggle = null,
  // The fitted sheet keeps these in its own toolbar, so the card leaves them out.
  slim = false,
}) {
  const accidental = useAccidental();
  const facts = [
    song.capo ? (
      <>
        Capo <b className="font-semibold text-foreground">{song.capo}</b>
      </>
    ) : null,
    song.bpm ? (
      <>
        <b className="font-semibold text-foreground tabular-nums">{tempo}</b> bpm
      </>
    ) : null,
  ].filter(Boolean);

  // The music first, then how the sheet reads: on a phone that is a row each.
  const settings = [
    { label: song.songKey ? 'Key' : 'Transpose', control: transposeControl },
    { label: 'Metronome', control: metronomeControl },
    { label: 'Text size', control: sizeControl },
  ];

  return (
    <header className="space-y-2">
      <BackLink href="/" label="Songs" className="no-print" />

      <div className="overflow-hidden rounded-xl border border-border bg-card print:border-0">
        {compact ? (
          <div className="no-print flex items-center gap-2 px-3 py-2 sm:px-4">
            <h1 className="min-w-0 truncate text-base font-bold tracking-tight">
              {song.title}
              <span className="ml-2 text-sm font-normal text-muted-foreground"><ArtistLink artist={song.artist} /></span>
            </h1>
            {onToggle ? (
              <button type="button" onClick={onToggle} aria-label="Show the full title card" title="Expand" className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
                <ChevronDown className="size-4" />
              </button>
            ) : null}
          </div>
        ) : null}
        <div className={compact ? 'hidden print:block print:p-0 print:text-left' : 'relative px-3 pt-6 pb-4 text-center sm:px-6 print:p-0 print:text-left'}>
          {onToggle ? (
            <button type="button" onClick={onToggle} aria-label="Collapse the title card" title="Collapse" className="no-print absolute top-2 right-2 grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
              <ChevronUp className="size-4" />
            </button>
          ) : null}
          {/* The title gets a line to itself; it is the one thing on the page that must never truncate. */}
          <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight text-balance">{song.title}</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">
            <ArtistLink artist={song.artist} />
          </p>

          {facts.length > 0 || song.songKey ? (
            // Spaced as items rather than run together as a sentence, each fact with room around it.
            <p className="mt-2 flex flex-wrap items-center justify-center gap-x-3 text-sm text-muted-foreground print:justify-start">
              {/* The key is a control below; only paper, which has no controls, needs it in words. */}
              {song.songKey ? (
                <span className="hidden print:inline">
                  Key <b className="font-semibold">{transposeName(song.songKey, transpose, accidental)}</b>
                </span>
              ) : null}
              {facts.map((fact, index) => (
                <span key={index} className="contents">
                  {index > 0 ? (
                    <span aria-hidden className="text-muted-foreground/60">
                      ·
                    </span>
                  ) : null}
                  <span>{fact}</span>
                </span>
              ))}
            </p>
          ) : null}

          <TagPills tags={song.tags} className="mt-3 justify-center print:justify-start" />

          {slim ? null : (
          <SongActions
            songId={song.id}
            title={song.title}
            favourite={song.favourite}
            mediaUrl={song.mediaUrl}
            className="mt-4 flex-wrap justify-center"
          />
          )}
        </div>

        {/* Hairlines between cells come from the gap showing the border colour behind them. One row
            where there is room, two by two on a phone. */}
        <dl hidden={slim} className="no-print grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-4">
          {settings.map(({ label, control }) => (
            <div key={label} className="flex flex-col items-center justify-center gap-2 bg-secondary/40 px-3 py-3">
              <dt className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{label}</dt>
              <dd className="flex items-center">{control}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}
