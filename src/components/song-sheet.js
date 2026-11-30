'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns3, ExternalLink, Guitar, ListMusic } from 'lucide-react';
import { SongActions } from '@/components/song-actions';
import { SheetView } from '@/components/sheet-view';
import { ChordDialog } from '@/components/chord-dialog';
import { SongsDrawer } from '@/components/songs-drawer';
import { PlayMode } from '@/components/play-mode';
import { MetronomeDrawer } from '@/components/metronome-drawer';
import { SaveNotice } from '@/components/save-notice';
import { SongCard } from '@/components/song-card';
import { VersionTabs } from '@/components/version-tabs';
import { SetlistBar } from '@/components/setlist-bar';
import { CapoHint } from '@/components/capo-hint';
import { suggestCapo } from '@/lib/capo';
import { saveItemCapo, saveItemTranspose } from '@/app/setlists/actions';
import { FitColumns } from '@/components/fit-sheet';
import { ChordGrid, ChordVisibility, MetronomeSettings, TextSize, Transpose } from '@/components/song-tools';
import { VideoTutorial } from '@/components/video-tutorial';
import { CollapsibleCard } from '@/components/collapsible-card';
import { siteConfig } from '@/components/config';
import { tokenizeSheet, sheetChords } from '@/lib/sheet/tokenize';
import { transposeSheet } from '@/lib/sheet/transpose';
import { saveBpm, saveMetronome, saveScrollSpeed, saveTranspose } from '@/app/songs/[id]/actions';
import { DEFAULT_BPM, DEFAULT_PRESET, PRESETS, isSilent, parsePattern, patternLabel, serialisePattern } from '@/lib/metronome';
import { initialSpeed } from '@/lib/scroll-speed';
import { useMetronome } from '@/lib/use-metronome';
import { useAutosave } from '@/lib/use-autosave';
import { useMediaQuery, useStoredChoice } from '@/lib/hooks';

// Every key is reachable within a tritone either way, so a wider range would only offer
// duplicate spellings of the same pitch.
const TRANSPOSE_LIMIT = 6;

/**
 * The song's chords as a card of their own, between the tutorial and the sheet, folded so the
 * sheet starts high. Folded, its title row still names every chord, in the order they come. Open,
 * it ends with somewhere to look a fingering up before drawing it here. That link sits under the
 * shapes rather than in the title row, which is all one button that folds the card.
 */
function ChordsCard({ chords, shapes, prefs, onOpen }) {
  const names = chords.length > 0 ? <span className="font-mono font-semibold text-chord">{chords.join('  ')}</span> : null;

  return (
    <CollapsibleCard icon={Guitar} title="Chords" summary={names}>
      <div className="space-y-3 p-4">
        <ChordGrid chords={chords} shapes={shapes} prefs={prefs} onOpen={onOpen} />
        <a
          href={siteConfig.links.reactChords}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          Look up other fingerings on react-chords
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
    </CollapsibleCard>
  );
}

/**
 * The song page below the header: the sheet scrolls in one area, and the bars stay under it.
 *
 * Top to bottom: the song's card, with what is set once before playing — the key, the metronome,
 * the text size; the tutorial and the song's chords, both folded; then the sheet. What is used while
 * playing is in the play bar, and a chord tapped in the sheet opens its shapes.
 */
export function SongSheet({ song: baseSong, shapes, prefs, songs, versions = [], setlist = null }) {
  const narrow = useMediaQuery('(max-width: 639px)');
  const defaultFontSize = narrow ? 0.9375 : 1.0625;

  const [transpose, setTranspose] = useState(baseSong.transpose);
  // In a setlist the capo belongs to the setlist entry; otherwise it is the song's own.
  const [capo, setCapo] = useState(baseSong.capo);
  const song = useMemo(() => ({ ...baseSong, capo }), [baseSong, capo]);
  const [capoApplied, setCapoApplied] = useState(null);
  const [capoDismissed, setCapoDismissed] = useState(false);
  const [capoHint, setCapoHint] = useStoredChoice('chordy.capo.hint', 'on', ['on', 'off']);
  const [view, setView] = useState('all');
  const [fontSize, setFontSize] = useState(null);
  const [tempo, setTempo] = useState(song.bpm ?? DEFAULT_BPM);
  const [pattern, setPattern] = useState(() => parsePattern(song.metronome) ?? { ...PRESETS[DEFAULT_PRESET] });
  const [speed, setSpeed] = useState(() => initialSpeed(song.scrollSpeed));
  const [panel, setPanel] = useState(null);
  const [chord, setChord] = useState(null);
  const [stage, setStage] = useState(false);
  // Como se vio la ultima vez (en este navegador): hoja normal o ajustada a la pantalla.
  const [layout, setLayout] = useStoredChoice('chordy.sheet.layout', 'normal', ['normal', 'fit']);
  const fitted = layout === 'fit';
  // The title card, collapsed or not, is remembered for each way of reading the sheet.
  const [cardFit, setCardFit] = useStoredChoice('chordy.card.fit', 'compact', ['compact', 'full']);
  const [cardNormal, setCardNormal] = useStoredChoice('chordy.card.normal', 'full', ['compact', 'full']);
  const cardCompact = (fitted ? cardFit : cardNormal) === 'compact';
  const toggleCard = () => (fitted ? setCardFit : setCardNormal)(cardCompact ? 'full' : 'compact');
  const sheetTop = useRef(null);
  const bar = useRef(null);
  const [barHeight, setBarHeight] = useState(64);
  useEffect(() => {
    const el = bar.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(() => setBarHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The grid lives in a drawer and the transport in the play bar, so the engine belongs to
  // whatever contains both.
  const { running, toggle: toggleMetronome, playhead } = useMetronome(pattern, tempo);

  // Local state drives the render so every tap is instant; each write is coalesced so a run of
  // taps costs one round trip. None of these has a save button, so a failure has to be visible.
  const saves = [
    useAutosave(transpose, (value) => (setlist ? saveItemTranspose(setlist.item.id, value) : saveTranspose(song.id, value)), { initial: baseSong.transpose }),
    useAutosave(capo, (value) => (setlist ? saveItemCapo(setlist.item.id, value) : Promise.resolve()), { initial: baseSong.capo }),
    useAutosave(tempo, (value) => saveBpm(song.id, value), { initial: song.bpm ?? DEFAULT_BPM }),
    useAutosave(pattern, (value) => saveMetronome(song.id, serialisePattern(value)), { serialise: serialisePattern }),
    useAutosave(speed, (value) => saveScrollSpeed(song.id, value), { initial: initialSpeed(song.scrollSpeed) }),
  ];
  const failed = saves.some((save) => save.status === 'error');
  const retry = () => saves.filter((save) => save.status === 'error').forEach((save) => save.retry());

  const shift = useCallback(
    (delta) => setTranspose((current) => Math.min(TRANSPOSE_LIMIT, Math.max(-TRANSPOSE_LIMIT, current + delta))),
    [],
  );

  useEffect(() => {
    document.body.dataset.stage = String(stage);
    return () => {
      delete document.body.dataset.stage;
    };
  }, [stage]);

  // Stage mode decides, and fullscreen follows it. Fullscreen can be refused (iPhone Safari has
  // none), in which case the stage layout applies on its own.
  const toggleStage = useCallback(async () => {
    if (stage) {
      setStage(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      return;
    }
    setStage(true);
    await document.documentElement.requestFullscreen?.().catch(() => {});
  }, [stage]);

  // Fullscreen left by the browser's own means — Escape, a system gesture — leaves stage mode with
  // it, so the title, the header and the tools come back instead of staying hidden.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setStage(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // The list mirrors what is on screen, so a transposed song lists the chords you are
  // actually playing rather than the ones as written.
  const chords = useMemo(
    () => sheetChords(transposeSheet(tokenizeSheet(song.body), transpose)),
    [song.body, transpose],
  );

  // A quiet capo suggestion, only when the shapes are mostly barre chords and a capo would open them.
  const capoSuggestion = useMemo(
    () => (capoHint === 'on' && !capoDismissed && !capoApplied ? suggestCapo(chords, transpose + TRANSPOSE_LIMIT) : null),
    [chords, capoHint, capoDismissed, capoApplied, transpose],
  );
  const applyCapo = () => {
    setTranspose((t) => t - capoSuggestion.capo);
    setCapoApplied(capoSuggestion.capo);
    if (setlist) setCapo(capoSuggestion.capo);
  };
  const undoCapo = () => {
    setTranspose((t) => t + capoApplied);
    if (setlist) setCapo(baseSong.capo);
    setCapoApplied(null);
  };

  // The sheet and the chord card open the same dialog.
  const openChord = setChord;
  const openPanel = (name) => setPanel((current) => (current === name ? null : name));
  const panelProps = (name) => ({ open: panel === name, onOpenChange: (open) => setPanel(open ? name : null) });

  const transposeControl = (
    <Transpose
      songKey={song.songKey}
      transpose={transpose}
      limit={TRANSPOSE_LIMIT}
      onBy={shift}
      onReset={() => setTranspose(0)}
    />
  );
  const metronomeControl = <MetronomeSettings label={patternLabel(pattern)} tempo={tempo} onOpen={() => setPanel('metronome')} />;
  const chordsControl = <ChordVisibility view={view} onView={setView} />;
  const songsControl = (
    <button
      type="button"
      onClick={() => openPanel('songs')}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-background px-2.5 text-xs font-medium shadow-xs hover:bg-accent"
    >
      <ListMusic className="size-4" />
      Songs
    </button>
  );
  const sizeControl = (
    <TextSize fontSize={fontSize ?? defaultFontSize} defaultFontSize={defaultFontSize} onFontSize={setFontSize} />
  );

  return (
    <div data-song-page className="flex flex-1 flex-col">
      <div className="flex-1">
        <div className="mx-auto w-full max-w-3xl px-4 pt-4 pb-10 lg:pt-6">
          <article className="min-w-0 space-y-5">
            {setlist ? <SetlistBar context={setlist} capo={capo} onCapo={setCapo} /> : null}

            <div className="hide-in-stage">
              <SongCard
                song={song}
                transpose={transpose}
                tempo={tempo}
                transposeControl={transposeControl}
                metronomeControl={metronomeControl}
                chordsControl={chordsControl}
                sizeControl={sizeControl}
                compact={cardCompact}
                onToggle={toggleCard}
                slim={fitted}
              />
            </div>

            <CapoHint
              suggestion={capoSuggestion}
              applied={capoApplied}
              onApply={applyCapo}
              onUndo={undoCapo}
              onDismiss={() => setCapoDismissed(true)}
              onNever={() => setCapoHint('off')}
            />

            <div className="no-print hide-in-stage flex items-center gap-2">
              <Columns3 className="size-4 text-muted-foreground" />
              <div role="radiogroup" aria-label="Vista de la hoja" className="flex rounded-xl bg-secondary p-1 text-sm">
                {[
                  ['normal', 'Normal'],
                  ['fit', 'Ajustada a la pantalla'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={layout === id}
                    onClick={() => {
                      setLayout(id);
                      // Al pasar a ajustada, la hoja queda justo en pantalla; arriba siguen las herramientas.
                      if (id === 'fit') requestAnimationFrame(() => sheetTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                    }}
                    className={layout === id ? 'h-8 rounded-lg bg-background px-3 font-medium shadow-xs' : 'h-8 rounded-lg px-3 text-muted-foreground hover:text-foreground'}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <VersionTabs versions={versions} currentId={song.id} />

            <VideoTutorial url={song.tutorialUrl} />

            <ChordsCard chords={chords} shapes={shapes} prefs={prefs} onOpen={openChord} />

            <div ref={sheetTop} className="scroll-mt-2" />
            {fitted ? (
              <FitColumns
                body={song.body}
                transpose={transpose}
                showChords={view === 'all'}
                onChord={openChord}
                // Una pantalla justa: todo el alto menos la barra de abajo y un margen.
                height={`calc(100dvh - ${barHeight}px - 1rem)`}
                // Las mismas herramientas de la tarjeta, a mano arriba de la hoja.
                toolbar={[
                  { label: '', control: songsControl },
                  {
                    label: ' ',
                    control: (
                      <SongActions songId={song.id} title={song.title} favourite={song.favourite} mediaUrl={song.mediaUrl} className="[&_a]:h-8 [&_button]:h-8 [&_button[data-slot=button]]:text-xs" />
                    ),
                  },
                  { label: song.songKey ? 'Key' : 'Transpose', control: transposeControl },
                  { label: 'Metronome', control: metronomeControl },
                  { label: 'Chords', control: chordsControl },
                  { label: 'Text size', control: sizeControl },
                ]}
                scale={(fontSize ?? defaultFontSize) / defaultFontSize}
                basePx={defaultFontSize * 16}
              />
            ) : (
              <SheetView
                body={song.body}
                transpose={transpose}
                showChords={view === 'all'}
                showLyrics
                fontSize={fontSize}
                onChord={openChord}
              />
            )}
          </article>
        </div>
      </div>

      <div ref={bar} className="no-print sticky bottom-0 z-30">
        <SaveNotice failed={failed} onRetry={retry} className="absolute inset-x-0 bottom-full mb-2 px-4" />

        <PlayMode
          speed={speed}
          onSpeed={setSpeed}
          onPanel={openPanel}
          onTransposeBy={shift}
          stage={stage}
          onToggleStage={toggleStage}
          metronomeRunning={running}
          metronomeSilent={isSilent(pattern)}
          onToggleMetronome={toggleMetronome}
        />
      </div>

      <SongsDrawer {...panelProps('songs')} songs={songs} currentId={song.id} />
      <ChordDialog chord={chord} onClose={() => setChord(null)} shapes={shapes} songId={song.id} prefs={prefs} />
      <MetronomeDrawer
        {...panelProps('metronome')}
        bpm={tempo}
        onBpm={setTempo}
        pattern={pattern}
        onPattern={setPattern}
        running={running}
        playhead={playhead}
        onToggle={toggleMetronome}
      />
    </div>
  );
}
