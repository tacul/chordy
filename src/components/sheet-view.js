'use client';

import { useMemo, useState } from 'react';
import { tokenizeSheet } from '@/lib/sheet/tokenize';
import { transposeSheet } from '@/lib/sheet/transpose';
import { sectionKind } from '@/lib/sheet/sections';
import { pairLine, wordsOf } from '@/lib/sheet/pair';
import { notateSheet } from '@/lib/notation';
import { useAccidental, useNotation } from '@/components/notation-context';
import { ChordDialog } from '@/components/chord-dialog';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

function ChordButton({ text, name, onSelect, className }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(name ?? text)}
      className={cn(
        // The pseudo-element widens the tap target past the glyphs without moving a column:
        // a one-letter chord is otherwise a 9px-wide button.
        'relative rounded-sm font-semibold text-chord',
        'after:absolute after:-inset-x-1.5 after:-inset-y-1 hover:text-chord-hover',
        'active:text-chord-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        className,
      )}
    >
      {text}
    </button>
  );
}

// For every line that keeps its own spacing (chords with no words under them, lyrics alone, tab):
// the spaces stay as written, and the line carries on below at the screen's edge instead of
// running off it. A run with no space to break at (a tab line) breaks anywhere.
// A chorus sits in a softly tinted block with an accent edge, so it stands out without shouting.
// Verses and bridges sit quieter than the chorus: the verse with just a thin rule on the left, the
// bridge in italics on a faint panel with a dashed rule.
const VERSE_BOX = 'border-l-2 border-muted-foreground/25 py-1 pl-3 [box-decoration-break:clone] [&>div:first-child]:mt-0';
const BRIDGE_BOX = 'rounded-md border-l-2 border-dashed border-muted-foreground/45 bg-muted/50 px-3 py-2 italic text-sheet-foreground/75 [box-decoration-break:clone] [&>div:first-child]:mt-0';
const boxFor = (kind) => (kind === 'verse' ? VERSE_BOX : kind === 'bridge' ? BRIDGE_BOX : CHORUS_BOX);
const CHORUS_BOX = 'rounded-md border-l-[3px] border-primary/70 bg-primary/[0.07] px-3 py-2 [box-decoration-break:clone] [&>div:first-child]:mt-0';

const KEEP_SPACING = 'whitespace-pre-wrap [overflow-wrap:anywhere]';

function ExactLine({ line, onSelect }) {
  const parts = [];
  let cursor = 0;

  for (const token of line.tokens) {
    if (token.column > cursor) parts.push(line.text.slice(cursor, token.column));

    parts.push(
      token.chord
        ? <ChordButton key={`${token.column}-${token.text}`} text={token.text} name={token.name} onSelect={onSelect} />
        : token.text,
    );
    cursor = token.column + token.text.length;
  }

  if (cursor < line.text.length) parts.push(line.text.slice(cursor));

  return <div className={cn('font-semibold', KEEP_SPACING)}>{parts}</div>;
}

function WrappedPair({ chordLine, lyricLine, onSelect }) {
  const words = wordsOf(pairLine(chordLine, lyricLine));

  return (
    <div className="flex flex-wrap items-start">
      {words.map((word, index) => (
        // A word, its chords above it, moves to the next row as one. Only a word wider than the
        // screen gives way: it shrinks, and its words break under their chords where they must.
        <span key={index} className="flex min-w-0 items-start">
          {word.map((segment, segmentIndex) => (
            // A fixed first row keeps the chord and lyric rows aligned across words even
            // where a word has no chord above it.
            <span key={segmentIndex} className="grid grid-rows-[1.5em_auto] items-start">
              {segment.chord?.chord ? (
                <ChordButton text={segment.chord.text} name={segment.chord.name} onSelect={onSelect} className="justify-self-start pr-3" />
              ) : segment.chord ? (
                <span className="pr-3 font-semibold">{segment.chord.text}</span>
              ) : (
                <span />
              )}
              <span className={KEEP_SPACING}>{segment.text}</span>
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

export function SheetView({
  body,
  transpose = 0,
  showChords = true,
  showLyrics = true,
  // Chords stay over their syllables while long lines wrap; turning it off is only for tools that
  // must show the raw columns.
  wrap = true,
  fontSize = null,
  shapes,
  songId = null,
  prefs,
  // A page that keeps its own chord dialog (the song page, shared with its chord card) takes the
  // tap; anywhere else the sheet opens a dialog of its own.
  onChord = null,
  // "Ajustar a la pantalla" (homelab): las lineas no se cortan y se agrupan en bloques (estrofas y
  // secciones) que nunca se parten entre columnas. El contenedor de columnas lo arma quien llama.
  columns = false,
  // En columnas, permitir cortar lineas (una sola columna angosta): acordes sobre su silaba.
  columnsWrap = false,
  sheetRef = null,
  sheetStyle = undefined,
  // Sections (by line index) folded to just their title, and the tap that folds/unfolds one.
  collapsed = null,
  onToggleSection = null,
  activeSection = null,
  // Fit view: tabs wider than the lyrics are drawn smaller so they do not set the column width.
  tabScale = 1,
  // Fit view: a section's box is not split between columns (set by the fit measurement).
  keepSections = false,
}) {
  const [chord, setChord] = useState(null);
  const select = onChord ?? setChord;

  const notation = useNotation();
  const accidental = useAccidental();
  const lines = useMemo(
    () => notateSheet(transposeSheet(tokenizeSheet(body), transpose, accidental), notation),
    [body, transpose, notation, accidental],
  );

  // Pairing a chord with the lyric fragment beneath it is what allows a row to reflow,
  // but it only makes sense when both are on screen.
  const paired = (!columns || columnsWrap) && wrap && showChords && showLyrics;

  const rendered = [];
  // Para el modo columnas: que es cada cosa dibujada (seccion, linea o blanco).
  const kinds = [];
  const choruses = [];
  let inChorus = null;
  let hidden = false;
  const push = rendered.push.bind(rendered);
  rendered.push = (node, kind = 'line') => {
    kinds.push(kind);
    choruses.push(inChorus);
    return push(node);
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (line.type === 'section') {
      inChorus = sectionKind(line.label);
      const folded = Boolean(collapsed?.has(index));
      hidden = folded;
      const title = onToggleSection ? (
        <button
          type="button"
          onClick={() => onToggleSection(index)}
          aria-expanded={!folded}
          title={folded ? 'Show this section' : 'Hide this section'}
          className="no-print -ml-1 inline-flex cursor-pointer items-center gap-1 rounded px-1 uppercase hover:bg-muted/60 hover:text-foreground"
        >
          <ChevronRight className={cn('size-3.5 transition-transform', !folded && 'rotate-90')} aria-hidden />
          {line.label}
        </button>
      ) : (
        line.label
      );
      rendered.push(
        <div
          key={index}
          data-section={index}
          className={cn('mt-6 mb-1.5 scroll-mt-24 font-sans text-xs font-semibold tracking-widest text-muted-foreground uppercase first:mt-0', activeSection === index && 'text-foreground [&_button]:bg-muted')}
        >
          {title}
        </div>,
        'section',
      );
      continue;
    }

    // A folded section keeps only its title; the end marker still closes its box.
    if (hidden && line.type !== 'end') continue;

    if (line.type === 'end') {
      // Closes the section above: the chorus box stops here, and nothing is drawn.
      inChorus = null;
      hidden = false;
      rendered.push(<div key={index} className="h-2" />, 'end');
      continue;
    }

    if (line.type === 'tab') {
      if (showChords) {
        rendered.push(
          <div key={index} className={cn('text-muted-foreground', KEEP_SPACING)} style={tabScale < 1 ? { fontSize: `${tabScale}em` } : undefined}>
            {line.text}
          </div>,
        );
      }
      continue;
    }

    if (line.type === 'chords') {
      if (!showChords) continue;

      // A chord-only line has no lyric to align to, so it keeps its original spacing
      // even when wrapping — that spacing is usually the riff's rhythm.
      const lyricLine = paired && lines[index + 1]?.type === 'lyrics' ? lines[index + 1] : null;

      if (lyricLine) {
        rendered.push(<WrappedPair key={index} chordLine={line} lyricLine={lyricLine} onSelect={select} />);
        index += 1;
      } else {
        rendered.push(<ExactLine key={index} line={line} onSelect={select} />);
      }
      continue;
    }

    if (line.type === 'lyrics') {
      if (showLyrics) {
        // Una palabra sin cortes (una fila de puntos, una URL) no puede ensanchar la pagina.
        rendered.push(<div key={index} className={paired ? "[overflow-wrap:anywhere]" : KEEP_SPACING}>{line.text}</div>);
      }
      continue;
    }

    rendered.push(<div key={index} className={showChords && showLyrics ? 'h-4' : 'h-2'} />, 'blank');
  }

  let content = rendered;
  if (columns) {
    const blocks = [];
    let current = [];
    let flag = false;
    let opens = false;
    const close = () => {
      if (current.length) blocks.push({ nodes: current, chorus: flag, opens: opens });
      current = [];
    };
    rendered.forEach((node, i) => {
      if (kinds[i] === 'blank' || kinds[i] === 'end') return close();
      if (kinds[i] === 'section') close();
      if (current.length === 0) {
        flag = choruses[i];
        opens = kinds[i] === 'section';
      }
      current.push(node);
    });
    close();
    const out = [];
    for (let i = 0; i < blocks.length; i += 1) {
      const block = blocks[i];
      if (!block.chorus) {
        out.push(
          <div key={`b${i}`} className="mb-[1.1em] break-inside-avoid [&>div:first-child]:mt-0">
            {block.nodes}
          </div>,
        );
        continue;
      }
      // Every block of one chorus goes in the same box, and the box may break between columns.
      const group = [block];
      let end = i + 1;
      while (end < blocks.length && blocks[end].chorus === block.chorus && !blocks[end].opens) {
        group.push(blocks[end]);
        end += 1;
      }
      out.push(
        <div key={`c${i}`} className={cn(boxFor(block.chorus), 'section-box mb-[1.1em]')}>
          {group.map((b, j) => (
            <div key={j} className={cn('[&>div:first-child]:mt-0', j > 0 && 'mt-[1.1em]')}>{b.nodes}</div>
          ))}
        </div>,
      );
      i = end - 1;
    }
    content = out;
  } else if (choruses.some(Boolean)) {
    const out = [];
    for (let i = 0; i < rendered.length; i += 1) {
      if (!choruses[i]) {
        out.push(rendered[i]);
        continue;
      }
      let end = i;
      while (end < rendered.length && choruses[end] === choruses[i] && (end === i || kinds[end] !== 'section')) end += 1;
      // A trailing blank line belongs outside the box.
      let last = end;
      while (last > i && kinds[last - 1] === 'blank') last -= 1;
      out.push(
        <div key={`c${i}`} className={boxFor(choruses[i])}>
          {rendered.slice(i, last)}
        </div>,
        ...rendered.slice(last, end),
      );
      i = end - 1;
    }
    content = out;
  }

  return (
    <>
      <div
        // Not a scroll box in either direction: every line wraps, so the page is the one thing
        // that scrolls. (A sideways box also scrolled up and down by the 4px the chords' tap areas
        // reach past the last line, and took the first swipe each way.)
        ref={sheetRef}
        data-keep={keepSections ? '1' : undefined}
        className={cn('chord-sheet min-w-0 font-mono text-sheet-foreground [&[data-keep]_.section-box]:break-inside-avoid', columns && !columnsWrap && '[&_*]:whitespace-pre')}
        style={sheetStyle ?? (fontSize ? { '--sheet-size': `${fontSize}rem` } : undefined)}
      >
        {content}
      </div>

      {onChord ? null : (
        <ChordDialog chord={chord} shapes={shapes} songId={songId} prefs={prefs} onClose={() => setChord(null)} />
      )}
    </>
  );
}
