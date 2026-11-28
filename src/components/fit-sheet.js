'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { SheetView } from '@/components/sheet-view';

// "Ajustar a la pantalla": toda la cancion en una sola pantalla, en columnas, con el tamaño de
// letra mas grande que entre. Se recalcula al girar el telefono o cambiar la ventana.
const MIN_PX = 7;
const MAX_PX = 40;

export function FitSheet({ song, transpose, showChords, onChord, onClose }) {
  const sheet = useRef(null);
  const [size, setSize] = useState(null);

  // Ancho de columna: la linea mas larga (en caracteres de ancho fijo) y un poco de aire.
  const longest = useMemo(
    () => Math.max(20, ...song.body.split('\n').map((l) => l.replace(/\s+$/, '').length)) + 2,
    [song.body],
  );

  const fit = useCallback(() => {
    const el = sheet.current;
    if (!el) return;
    const fits = () => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    let lo = MIN_PX;
    let hi = MAX_PX;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      el.style.setProperty('--sheet-size', `${mid / 16}rem`);
      if (fits()) lo = mid;
      else hi = mid;
    }
    el.style.setProperty('--sheet-size', `${lo / 16}rem`);
    setSize(lo);
  }, []);

  useLayoutEffect(() => {
    fit();
  }, [fit, transpose, showChords, song.body]);

  useEffect(() => {
    const el = sheet.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(() => fit());
    observer.observe(el.parentElement);
    // Las fuentes pueden cargar despues del primer calculo.
    document.fonts?.ready?.then(() => fit());
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      observer.disconnect();
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [fit, onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={`${song.title}, ajustada a la pantalla`} className="fixed inset-0 z-40 flex flex-col bg-background">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
        <p className="min-w-0 flex-1 truncate text-sm">
          <b className="font-semibold">{song.title}</b>
          {song.artist && song.artist !== 'Unknown' ? <span className="text-muted-foreground"> · {song.artist}</span> : null}
          {size && size <= MIN_PX + 0.5 ? <span className="ml-2 text-xs text-muted-foreground">(no entra entera: desplazá a los costados)</span> : null}
        </p>
        <button type="button" onClick={onClose} aria-label="Cerrar (Esc)" title="Cerrar (Esc)" className="grid size-10 shrink-0 place-items-center rounded-xl hover:bg-accent">
          <X className="size-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 px-3 pt-3 pb-2 sm:px-5">
        <SheetView
          body={song.body}
          transpose={transpose}
          showChords={showChords}
          showLyrics
          columns
          onChord={onChord}
          sheetRef={sheet}
          sheetStyle={{
            height: '100%',
            columnWidth: `${longest * 0.6}em`,
            columnGap: '2.5em',
            columnFill: 'auto',
            columnRule: '1px solid var(--border)',
            overflowX: 'auto',
            overflowY: 'hidden',
          }}
        />
      </div>
    </div>
  );
}
