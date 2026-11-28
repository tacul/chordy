'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SheetView } from '@/components/sheet-view';

// Hoja "ajustada" (homelab): toda la cancion en el alto de una pantalla, en columnas, con el
// tamaño de letra mas grande que entre. Va en el lugar de la hoja normal, entre las herramientas
// de arriba y la barra de abajo, y se recalcula al girar el telefono o cambiar la ventana.
const MIN_PX = 7;
const MAX_PX = 40;

export function FitColumns({ body, transpose, showChords, onChord, height, toolbar = [], scale = 1 }) {
  const sheet = useRef(null);
  const anchor = useRef(null);
  const [tooLong, setTooLong] = useState(false);
  // La pagina centra todo en una columna angosta; la hoja ajustada se sale de ella y usa el ancho
  // visible de la ventana (sin la barra de desplazamiento, para no generar scroll de costado).
  const [box, setBox] = useState(null);
  const measure = useCallback(() => {
    const el = anchor.current;
    if (!el) return;
    const viewport = document.documentElement.clientWidth;
    const left = el.getBoundingClientRect().left;
    const gutter = viewport >= 640 ? 24 : 12;
    setBox((prev) => {
      const next = { marginLeft: gutter - left, width: viewport - gutter * 2 };
      return prev && prev.marginLeft === next.marginLeft && prev.width === next.width ? prev : next;
    });
  }, []);

  // Ancho de columna: la linea mas larga (en caracteres de ancho fijo) y un poco de aire.
  const longest = useMemo(() => Math.max(20, ...body.split('\n').map((l) => l.replace(/\s+$/, '').length)) + 2, [body]);

  const fit = useCallback(() => {
    const el = sheet.current;
    if (!el || !el.clientHeight) return;
    const fits = () => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    let lo = MIN_PX;
    let hi = MAX_PX;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      el.style.setProperty('--sheet-size', `${mid / 16}rem`);
      if (fits()) lo = mid;
      else hi = mid;
    }
    // "Text size" hace de zoom sobre el ajuste: 100% = entra justo.
    el.style.setProperty('--sheet-size', `${(lo * scale) / 16}rem`);
    setTooLong(!fits());
  }, [scale]);

  useLayoutEffect(() => {
    fit();
  }, [fit, transpose, showChords, body, height]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const el = sheet.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(() => fit());
    observer.observe(el);
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    document.fonts?.ready?.then(() => fit());
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [fit, measure]);

  return (
    <div ref={anchor}>
    <div style={{ height, ...(box ?? {}) }} className="flex flex-col">
      {toolbar.length ? (
        <div className="no-print mb-2 flex shrink-0 flex-wrap items-center justify-center gap-x-5 gap-y-1.5 rounded-xl border border-border bg-secondary/40 px-3 py-1.5">
          {toolbar.map(({ label, control }) => (
            <div key={label} className="flex items-center gap-2">
              <span className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{label}</span>
              {control}
            </div>
          ))}
        </div>
      ) : null}
      {tooLong ? <p className="mb-1 text-xs text-muted-foreground">No entra entera: deslizá a los costados.</p> : null}
      <SheetView
        body={body}
        transpose={transpose}
        showChords={showChords}
        showLyrics
        columns
        onChord={onChord}
        sheetRef={sheet}
        sheetStyle={{
          flex: '1 1 0',
          minHeight: 0,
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
