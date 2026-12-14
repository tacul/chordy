'use client';

import { useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, Minimize2, ScrollText, CirclePlay, ExternalLink, Guitar, Layers, ListMusic } from 'lucide-react';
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
import { ChordGrid, MetronomeSettings, TextSize, Transpose } from '@/components/song-tools';
import { ArtistLink } from '@/components/artist-link';
import { VideoTutorial } from '@/components/video-tutorial';
import { CollapsibleCard } from '@/components/collapsible-card';
import { siteConfig } from '@/components/config';
import { tokenizeSheet, sheetChords } from '@/lib/sheet/tokenize';
import { transposeSheet } from '@/lib/sheet/transpose';
import { saveAccidental, saveBpm, saveMetronome, saveNotation, saveScrollSpeed, saveTranspose } from '@/app/songs/[id]/actions';
import { AccidentalContext, NotationContext } from '@/components/notation-context';
import { chordLabel } from '@/lib/notation';
import { DEFAULT_BPM, DEFAULT_PRESET, PRESETS, isSilent, parsePattern, patternLabel, serialisePattern } from '@/lib/metronome';
import { initialSpeed } from '@/lib/scroll-speed';
import { useMetronome } from '@/lib/use-metronome';
import { useAutosave } from '@/lib/use-autosave';
import { useMediaQuery, useStoredChoice } from '@/lib/hooks';
import { artistOf } from '@/lib/display';
import { shouldIgnoreShortcut } from '@/lib/keys';
import { cn } from '@/lib/utils';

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
  const notation = useContext(NotationContext);
  const names = chords.length > 0 ? <span className="font-mono font-semibold text-chord">{chords.map((c) => chordLabel(c, notation)).join('  ')}</span> : null;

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
const FOLDS_KEY = 'chordy.folds';
const unpackFolds = (saved, length) => (Array.isArray(saved) && saved[0] === length ? saved.slice(1) : []);
const readLocalFolds = () => {
  try {
    return JSON.parse(localStorage.getItem(FOLDS_KEY)) ?? {};
  } catch {
    return {};
  }
};
const localFolds = (id, length) => unpackFolds(readLocalFolds()[id], length);
// Kept on the account (so every device agrees) and in this browser (so it also works offline).
function saveFolds(id, length, indexes, offline) {
  const value = indexes.length ? [length, ...indexes] : null;
  try {
    const all = readLocalFolds();
    delete all[id];
    if (value) all[id] = value;
    localStorage.setItem(FOLDS_KEY, JSON.stringify(all));
  } catch {}
  if (offline) return;
  fetch('/api/folds', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ songId: id, folds: value }),
    keepalive: true,
  }).catch(() => {});
}

export function SongSheet({ song: baseSong, shapes, prefs, songs, versions = [], setlist = null, notation: savedNotation = 'american', accidental: savedAccidental = 'auto', folds: savedFolds = null, sheets = [], viewing = null, defaultSheet = null, offline = false }) {
  // Offline, the same page runs from the copy on the device: nothing is sent to the server, and a move
  // to another song is handed to the offline reader (which asks to be told) instead of the router.
  const remote = (call) => (offline ? Promise.resolve() : call());
  // Looking at another version of the song: nothing about it is written to the song.
  const alt = viewing != null;
  const own = (call) => (offline || alt ? Promise.resolve() : call());
  const versionCount = Math.max(sheets.length > 0 ? sheets.length + 1 : 0, versions.length > 1 ? versions.length : 0);
  const navigate = (href) => {
    const handled = !window.dispatchEvent(new CustomEvent('chordy:navigate', { detail: { href }, cancelable: true }));
    if (!handled) router.push(href);
  };
  // Chord notation is the user's, not the song's: set here, remembered on their account.
  const [notation, setNotation] = useState(savedNotation === 'latin' ? 'latin' : 'american');
  const switchNotation = () => {
    const next = notation === 'latin' ? 'american' : 'latin';
    setNotation(next);
    remote(() => saveNotation(next)).catch(() => {});
  };
  // Flats or sharps: also the user's, not the song's. Until they pick one, the sheet is left as it is.
  const [accidentalPref, setAccidentalPref] = useState(savedAccidental === 'flat' || savedAccidental === 'sharp' ? savedAccidental : 'auto');
  const accidental = accidentalPref === 'auto' ? null : accidentalPref;
  const switchAccidental = () => {
    const next = accidentalPref === 'flat' ? 'sharp' : 'flat';
    setAccidentalPref(next);
    remote(() => saveAccidental(next)).catch(() => {});
  };
  const narrow = useMediaQuery('(max-width: 639px)');
  const defaultFontSize = narrow ? 0.9375 : 1.0625;

  const [transpose, setTranspose] = useState(baseSong.transpose);
  // In a setlist the capo belongs to the setlist entry; otherwise it is the song's own.
  const [capo, setCapo] = useState(baseSong.capo);
  const song = useMemo(() => ({ ...baseSong, capo }), [baseSong, capo]);
  const [capoApplied, setCapoApplied] = useState(null);
  const [capoDismissed, setCapoDismissed] = useState(false);
  const [capoHint, setCapoHint] = useStoredChoice('chordy.capo.hint', 'on', ['on', 'off']);
  const [fontSize, setFontSize] = useState(null);
  // Sections folded to their title (by line index); a different song or edit starts unfolded.
  const [collapsed, setCollapsed] = useState(() => new Set(offline ? localFolds(alt ? `${song.id}v${viewing}` : song.id, song.body.length) : unpackFolds(alt ? null : savedFolds, song.body.length)));
  const [activeSection, setActiveSection] = useState(null);
  const [collapsedFor, setCollapsedFor] = useState(song.body);
  if (collapsedFor !== song.body) {
    setCollapsedFor(song.body);
    setCollapsed(new Set());
    setActiveSection(null);
  }
  const toggleSection = (index) => {
    const next = new Set(collapsed);
    if (!next.delete(index)) next.add(index);
    setCollapsed(next);
    saveFolds(alt ? `${song.id}v${viewing}` : song.id, song.body.length, [...next], offline || alt);
  };
  // Sections: the lines that open one, to step through them and to fold them all at once.
  const sectionLines = useMemo(
    () => tokenizeSheet(song.body).flatMap((line, index) => (line.type === 'section' ? [index] : [])),
    [song.body],
  );
  const stepSection = (step) => {
    if (sectionLines.length === 0) return;
    const at = sectionLines.indexOf(activeSection);
    const next = at < 0 ? (step > 0 ? 0 : sectionLines.length - 1) : Math.min(sectionLines.length - 1, Math.max(0, at + step));
    setActiveSection(sectionLines[next]);
    // In the normal view the page scrolls to it; the fitted view is all on screen already.
    requestAnimationFrame(() => document.querySelector(`[data-section="${sectionLines[next]}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth', inline: 'nearest' }));
  };
  const allFolded = sectionLines.length > 0 && sectionLines.every((index) => collapsed.has(index));
  const foldAll = () => {
    const next = allFolded ? new Set() : new Set(sectionLines);
    setCollapsed(next);
    saveFolds(alt ? `${song.id}v${viewing}` : song.id, song.body.length, [...next], offline || alt);
  };
  const [tempo, setTempo] = useState(song.bpm ?? DEFAULT_BPM);
  const [pattern, setPattern] = useState(() => parsePattern(song.metronome) ?? { ...PRESETS[DEFAULT_PRESET] });
  const [speed, setSpeed] = useState(() => initialSpeed(song.scrollSpeed));
  const [panel, setPanel] = useState(null);
  const [chord, setChord] = useState(null);
  const [stage, setStage] = useState(false);
  // Como se vio la ultima vez (en este navegador): hoja normal o ajustada a la pantalla.
  const [layout, setLayout] = useStoredChoice('chordy.sheet.layout', 'fit', ['normal', 'fit']);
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
    useAutosave(transpose, (value) => own(() => (setlist ? saveItemTranspose(setlist.item.id, value) : saveTranspose(song.id, value))), { initial: baseSong.transpose }),
    useAutosave(capo, (value) => own(() => (setlist ? saveItemCapo(setlist.item.id, value) : Promise.resolve())), { initial: baseSong.capo }),
    useAutosave(tempo, (value) => own(() => saveBpm(song.id, value)), { initial: song.bpm ?? DEFAULT_BPM }),
    useAutosave(pattern, (value) => own(() => saveMetronome(song.id, serialisePattern(value))), { serialise: serialisePattern }),
    useAutosave(speed, (value) => own(() => saveScrollSpeed(song.id, value)), { initial: initialSpeed(song.scrollSpeed) }),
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
    () => sheetChords(transposeSheet(tokenizeSheet(song.body), transpose, accidental)),
    [song.body, transpose, accidental],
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
    <span className="inline-flex items-center gap-1.5">
      <Transpose
        songKey={song.songKey}
        transpose={transpose}
        limit={TRANSPOSE_LIMIT}
        accidental={accidental}
        onBy={shift}
        onReset={() => setTranspose(0)}
      />
      <button
        type="button"
        onClick={switchAccidental}
        data-shortcut="accidental"
        title={accidental === 'flat' ? 'Written with flats: switch to sharps' : accidental === 'sharp' ? 'Written with sharps: switch to flats' : 'Switch the black-key chords to flats'}
        aria-label={`Accidentals: ${accidental === 'flat' ? 'flats' : accidental === 'sharp' ? 'sharps' : 'as written'}. Switch to ${accidental === 'flat' ? 'sharps' : 'flats'}`}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-input bg-card font-mono text-[15px] font-semibold text-chord hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {accidental === 'flat' ? '♭' : accidental === 'sharp' ? '♯' : <span className="text-[13px] tracking-tighter">♯♭</span>}
      </button>
    </span>
  );
  const metronomeControl = <MetronomeSettings label={patternLabel(pattern)} tempo={tempo} onOpen={() => setPanel('metronome')} />;
  // The capo, where the song has one, sits beside the key: it is part of how the song is played.
  const capoControl = song.capo ? (
    <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-background px-2.5 text-xs text-muted-foreground shadow-xs" title={`Capo on fret ${song.capo}`}>
      Capo <b className="font-semibold text-foreground tabular-nums">{song.capo}</b>
    </span>
  ) : null;
  const notationControl = (
    <button
      type="button"
      onClick={switchNotation}
      data-shortcut="notation"
      title={notation === 'latin' ? 'Chords as Do Re Mi: switch to C D E' : 'Chords as C D E: switch to Do Re Mi'}
      aria-label={`Chord notation: ${notation === 'latin' ? 'Do Re Mi' : 'C D E'}. Switch`}
      className="inline-flex h-8 shrink-0 items-center rounded-lg bg-background px-2.5 font-mono text-xs font-semibold text-chord shadow-xs hover:bg-accent"
    >
      {notation === 'latin' ? 'Do Re' : 'C D E'}
    </button>
  );
  const songsControl = (
    <button
      type="button"
      onClick={() => openPanel('songs')}
      title={`Songs (now: ${song.title})`}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-background px-2.5 text-xs font-medium shadow-xs hover:bg-accent"
    >
      <ListMusic className="size-4" />
      <span className="max-sm:sr-only">Songs</span>
    </button>
  );
  const sizeControl = (
    <TextSize fontSize={fontSize ?? defaultFontSize} defaultFontSize={defaultFontSize} onFontSize={setFontSize} />
  );

  // The header has a slot for the page's own controls: the song page's bar lives there.
  const router = useRouter();
  const slot = useSyncExternalStore(
    () => () => {},
    () => document.getElementById('header-slot'),
    () => null,
  );
  // One extra row under the bar, opened by the chords, versions or tutorial buttons.
  const [row, setRow] = useState(null);
  const toggleRow = (name) => setRow((current) => (current === name ? null : name));
  const aboveSheet = useRef(null);
  const [fitTop, setFitTop] = useState(110);
  useLayoutEffect(() => {
    if (!fitted) return undefined;
    // How far down the page the sheet starts, so the fitted sheet takes exactly what is left.
    const measure = () => {
      const el = sheetTop.current;
      if (el) setFitTop(Math.round(el.getBoundingClientRect().top + window.scrollY));
    };
    const observer = new ResizeObserver(measure);
    const header = document.querySelector('header');
    if (header) observer.observe(header);
    if (aboveSheet.current) observer.observe(aboveSheet.current);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [fitted, stage]);

  // The library marks the song you were last in when you come back to it.
  useEffect(() => {
    try { sessionStorage.setItem('chordy.last', String(song.id)); } catch {}
  }, [song.id]);

  // Backspace goes back to the library, unless a field, a dialog or a panel has the keyboard.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Backspace' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (panel || chord || document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      navigate('/');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, chord, router]);

  // The rest of the keyboard on a song (the play bar has Space, [ ], P, F, W and + −). The arrows turn
  // to the previous and next section while no control has focus; with one focused they move between controls.
  // (The pad's shoulder buttons and the media keys still change song.)
  useEffect(() => {
    const goAdjacent = (step) => {
      if (setlist) {
        const link = step < 0 ? setlist.prev : setlist.next;
        if (link) navigate(`/songs/${link.songId}?setlist=${setlist.setlist.id}&item=${link.itemId}`);
        return;
      }
      let ids = null;
      try { ids = JSON.parse(sessionStorage.getItem('chordy.order') || 'null'); } catch {}
      if (!Array.isArray(ids) || !ids.includes(song.id)) ids = songs.map((s) => s.id);
      const target = ids[ids.indexOf(song.id) + step];
      if (target != null) navigate(`/songs/${target}`);
    };
    const onKey = (event) => {
      if (shouldIgnoreShortcut(event)) return;
      const key = event.key;
      if (event.shiftKey && /^[a-z]$/i.test(key)) return;
      const idle = !document.activeElement || document.activeElement === document.body;
      // The pad's shoulder buttons, and a keyboard's media keys, step through the songs whatever has focus.
      if (key === 'MediaTrackPrevious' || key === 'MediaTrackNext') {
        event.preventDefault();
        goAdjacent(key === 'MediaTrackPrevious' ? -1 : 1);
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
        if (!idle || event.shiftKey || sectionLines.length === 0) return;
        event.preventDefault();
        stepSection(key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (key === 'Enter') {
        if (!idle || event.shiftKey || activeSection == null || document.querySelector('[role="dialog"], [role="menu"]')) return;
        toggleSection(activeSection);
        event.preventDefault();
        return;
      }
      switch (key.toLowerCase()) {
        case 's': openPanel('songs'); break;
        case 'x': if (sectionLines.length > 0) foldAll(); break;
        case 'm': setPanel('metronome'); break;
        case 'v':
          setLayout(layout === 'fit' ? 'normal' : 'fit');
          window.scrollTo({ top: 0 });
          break;
        case 'c': if (!stage && chords.length > 0) toggleRow('chords'); break;
        case 'r': if (!stage && versionCount > 1) toggleRow('versions'); break;
        case 't': if (!stage && song.tutorialUrl) toggleRow('video'); break;
        case 'e': if (!offline && !alt) navigate(`/songs/${song.id}/edit`); break;
        case 'b': document.querySelector('[data-shortcut="favourite"]')?.click(); break;
        case '0': setTranspose(0); break;
        case ',': setFontSize(Math.max(0.75, (fontSize ?? defaultFontSize) - 0.125)); break;
        case '.': setFontSize(Math.min(1.75, (fontSize ?? defaultFontSize) + 0.125)); break;
        default: return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, setlist, songs, song.id, song.tutorialUrl, sectionLines, activeSection, collapsed, layout, stage, chords.length, versionCount, offline, alt, fontSize, defaultFontSize, setLayout]);

  const labelled = (label, control) => (
    <div key={label} className="flex shrink-0 items-center gap-1.5">
      <span className="hidden text-[10px] font-medium tracking-wider text-muted-foreground uppercase min-[1900px]:inline">{label}</span>
      {control}
    </div>
  );
  const layoutControl = (
    <div role="radiogroup" aria-label="Sheet view" className="flex shrink-0 rounded-lg bg-secondary p-0.5 text-xs">
      {[
        ['normal', 'Normal', 'Scroll through the sheet', ScrollText],
        ['fit', 'Fit', 'Fit the whole sheet to the screen', Minimize2],
      ].map(([id, label, hint, Icon]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={layout === id}
          title={hint}
          onClick={() => {
            setLayout(id);
            if (id === 'fit') window.scrollTo({ top: 0 });
          }}
          aria-label={label}
          className={cn('h-7 rounded-md px-2.5 max-sm:grid max-sm:w-8 max-sm:place-items-center max-sm:px-0', layout === id ? 'bg-background font-medium shadow-xs' : 'text-muted-foreground hover:text-foreground')}
        >
          <Icon className="size-4 sm:hidden" aria-hidden />
          <span className="max-sm:hidden">{label}</span>
        </button>
      ))}
    </div>
  );
  const sectionControl = sectionLines.length > 0 ? (
    <div className="flex shrink-0 items-center rounded-lg bg-secondary p-0.5 text-xs" role="group" aria-label="Sections">
      {[
        ['Previous section (←)', ChevronLeft, () => stepSection(-1)],
        ['Next section (→)', ChevronRight, () => stepSection(1)],
        [allFolded ? 'Show all sections (X)' : 'Hide all sections (X)', allFolded ? ChevronsUpDown : ChevronsDownUp, foldAll],
      ].map(([label, Icon, onClick]) => (
        <button key={label} type="button" title={label} aria-label={label} onClick={onClick} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground">
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  ) : null;
  const pill = (name, Icon, label, count) => (
    <button
      key={name}
      type="button"
      aria-expanded={row === name}
      onClick={() => toggleRow(name)}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium',
        row === name ? 'border-brand bg-secondary' : 'border-input bg-card hover:bg-accent',
      )}
    >
      <Icon className="size-4 text-brand" />
      {label}
      {count ? <span className="text-muted-foreground">{count}</span> : null}
      <ChevronDown className={cn('size-3.5 text-muted-foreground transition-transform', row === name && 'rotate-180')} />
    </button>
  );
  const toolbar = (
    <div className="bar-dense no-print flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto py-1 [scrollbar-width:none]">
      <div className="hidden max-w-44 min-w-0 shrink-0 leading-tight min-[1500px]:block min-[1700px]:max-w-60">
        <div className="truncate text-sm font-semibold" title={song.title}>{song.title}</div>
        <div className="truncate text-xs text-muted-foreground">
          <ArtistLink artist={song.artist} />
        </div>
      </div>
      {/* The controls sit in the middle of the bar; with too little room the margins give way and it scrolls. */}
      <div className="mx-auto flex shrink-0 items-center gap-2.5">
        <Link
          href="/"
          title="Back to all songs (Backspace)"
          aria-label="Back to all songs"
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
        </Link>
        {songsControl}
        {layoutControl}
        {sectionControl}
        <SongActions songId={song.id} title={song.title} favourite={song.favourite} mediaUrl={song.mediaUrl} offline={offline} alt={alt} part="main" labelClass="max-[1500px]:hidden" className="shrink-0 [&_button]:text-xs [&_a]:text-xs" />
        {labelled(song.songKey ? 'Key' : 'Transpose', transposeControl)}
        {labelled('Metronome', metronomeControl)}
        {capoControl}
        {notationControl}
        {labelled('Text size', sizeControl)}
        {stage
          ? null
          : [
              chords.length > 0 ? pill('chords', Guitar, 'Chords', chords.length) : null,
              versionCount > 1 ? pill('versions', Layers, 'Versions', versionCount) : null,
              song.tutorialUrl ? pill('video', CirclePlay, 'Tutorial') : null,
            ]}
        <SongActions songId={song.id} title={song.title} favourite={song.favourite} mediaUrl={song.mediaUrl} offline={offline} part="more" className="shrink-0" />
      </div>
    </div>
  );

  return (
    <NotationContext.Provider value={notation}>
    <AccidentalContext.Provider value={accidental}>
    <div data-song-page className="flex flex-1 flex-col">
      <div className="flex-1">
        <div className={cn('mx-auto w-full', fitted ? 'max-w-none px-3 pt-2 pb-2' : 'max-w-3xl px-4 pt-4 pb-10 lg:pt-6')}>
          <article className="min-w-0 space-y-3">
            <div ref={aboveSheet} className="space-y-3 empty:hidden">
              {setlist ? <SetlistBar context={setlist} capo={capo} onCapo={setCapo} /> : null}

              {fitted ? null : (
                <div className="hide-in-stage">
                  <SongCard
                    song={song}
                    transpose={transpose}
                    tempo={tempo}
                    transposeControl={transposeControl}
                    metronomeControl={metronomeControl}
                    sizeControl={sizeControl}
                    compact={cardCompact}
                    onToggle={toggleCard}
                    slim
                  />
                </div>
              )}

              <CapoHint
                suggestion={capoSuggestion}
                applied={capoApplied}
                onApply={applyCapo}
                onUndo={undoCapo}
                onDismiss={() => setCapoDismissed(true)}
                onNever={() => setCapoHint('off')}
              />

              {row && !stage ? (
                <div className="no-print rounded-xl border border-border bg-secondary/40 p-3">
                  {row === 'chords' ? (
                    <div className="space-y-3">
                      <ChordGrid chords={chords} shapes={shapes} prefs={prefs} onOpen={openChord} strip />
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
                  ) : null}
                  {row === 'versions' ? <VersionTabs versions={versions} currentId={song.id} sheets={sheets} viewing={viewing} song={{ id: song.id, ...(defaultSheet ?? { songKey: song.songKey, capo: song.capo }) }} /> : null}
                  {row === 'video' ? <VideoTutorial url={song.tutorialUrl} bare /> : null}
                </div>
              ) : null}
            </div>

            {stage ? <div className="no-print rounded-xl border border-border bg-secondary/40 px-2">{toolbar}</div> : null}

            <div ref={sheetTop} className="scroll-mt-2" />
            {fitted ? (
              <FitColumns
                body={song.body}
                transpose={transpose}
                showChords
                onChord={openChord}
                // What is left of the screen under the bar and the rows, minus the play bar.
                height={`calc(100dvh - ${fitTop}px - ${barHeight}px - 0.5rem)`}
                toolbar={[]}
                scale={(fontSize ?? defaultFontSize) / defaultFontSize}
                basePx={defaultFontSize * 16}
                collapsed={collapsed}
                onToggleSection={toggleSection}
                activeSection={activeSection}
              />
            ) : (
              <SheetView
                body={song.body}
                transpose={transpose}
                showChords
                showLyrics
                fontSize={fontSize}
                onChord={openChord}
                collapsed={collapsed}
                onToggleSection={toggleSection}
                activeSection={activeSection}
              />
            )}
          </article>
        </div>
      </div>

      {slot && !stage ? createPortal(toolbar, slot) : null}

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
    </AccidentalContext.Provider>
    </NotationContext.Provider>
  );
}
