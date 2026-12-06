'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SheetView } from '@/components/sheet-view';
import { tokenizeSheet } from '@/lib/sheet/tokenize';
import { cn } from '@/lib/utils';

// Hoja "ajustada". Dos comportamientos, elegidos solos:
// - "pantalla": si la cancion entra en una pantalla con letra legible, entra entera, en columnas,
//   con el tamaño mas grande posible.
// - "flujo": si no entra legible (cancion larga en un telefono) o se pide letra mas grande, usa
//   todo el ancho con tantas columnas como quepan a ese tamaño y la pagina sigue hacia abajo
//   (nunca hacia el costado). En una sola columna angosta, las lineas se cortan como en la vista
//   normal, con los acordes sobre su silaba.
const MIN_PX = 6;
const MAX_PX = 44;
// Por debajo de este tamaño ya no se lee: mejor seguir hacia abajo que achicar mas.
const LEGIBLE_PX = 8.5;

export function FitColumns({ body, transpose, showChords, onChord, height, toolbar = [], scale = 1, basePx = 16, collapsed = null, onToggleSection = null, activeSection = null }) {
  const sheet = useRef(null);
  const anchor = useRef(null);
  const [box, setBox] = useState(null);
  // Como se dibuja, junto con la "llave" de lo que se midio. Si la llave no coincide con la
  // actual (cambio la cancion, el tono, la ventana...), se vuelve a medir.
  const [layout, setLayout] = useState(null);
  const [resizeTick, setResizeTick] = useState(0);

  // Column width follows the longest line still showing: a folded section no longer holds the
  // columns open, and a tab much wider than the lyrics is drawn smaller (down to 60%) instead of
  // making every column that wide.
  const { longest, tabScale } = useMemo(() => {
    let widest = 20;
    let widestTab = 0;
    let hidden = false;
    tokenizeSheet(body).forEach((line, index) => {
      if (line.type === 'section') hidden = Boolean(collapsed?.has(index));
      else if (line.type === 'end') hidden = false;
      else if (hidden) return;
      const length = line.text.replace(/\s+$/, '').length;
      if (line.type === 'tab') widestTab = Math.max(widestTab, length);
      else widest = Math.max(widest, length);
    });
    const tabScale = widestTab > widest ? Math.max(0.6, widest / widestTab) : 1;
    return { longest: Math.max(widest, widestTab * tabScale) + 2, tabScale };
  }, [body, collapsed]);
  const charEm = 0.6;
  const gapEm = 2.5;

  // La hoja se sale de la columna angosta de la pagina y usa el ancho visible de la ventana.
  const measureBox = useCallback(() => {
    const el = anchor.current;
    if (!el) return;
    const viewport = document.documentElement.clientWidth;
    const left = el.getBoundingClientRect().left - (box?.marginLeft ?? 0);
    const gutter = viewport >= 640 ? 24 : 10;
    setBox((prev) => {
      const next = { marginLeft: Math.round(gutter - left), width: Math.round(viewport - gutter * 2) };
      return prev && prev.marginLeft === next.marginLeft && prev.width === next.width ? prev : next;
    });
  }, [box]);

  const decide = useCallback((measuredKey) => {
    const el = sheet.current;
    if (!el || !el.clientHeight || !el.clientWidth) return;
    const fits = () => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    const search = (keepSections) => {
      if (keepSections) el.dataset.keep = '1';
      else delete el.dataset.keep;
      let low = MIN_PX;
      let high = MAX_PX;
      for (let i = 0; i < 14; i++) {
        const mid = (low + high) / 2;
        el.style.setProperty('--sheet-size', `${mid / 16}rem`);
        if (fits()) low = mid;
        else high = mid;
      }
      return low;
    };
    // Sections stay whole in one column when that costs less than ~15% of the text size;
    // otherwise they may run over into the next column.
    let keep = true;
    let lo = search(true);
    delete el.dataset.keep;
    el.style.setProperty('--sheet-size', `${(lo * 1.15) / 16}rem`);
    if (fits()) {
      const split = search(false);
      if (split > lo * 1.15) {
        keep = false;
        lo = split;
      }
    }
    if (keep) el.dataset.keep = '1';
    else delete el.dataset.keep;
    el.style.setProperty('--sheet-size', `${lo / 16}rem`);
    const fitsAtAll = fits();
    const floor = LEGIBLE_PX;
    const width = el.clientWidth;
    if (fitsAtAll && lo >= floor && scale <= 1.001) {
      setLayout({ key: measuredKey, mode: 'screen', px: lo * scale, keep });
      return;
    }
    // Flujo: en pantalla ancha se mantiene la letra chica legible con varias columnas (lo mas
    // parecido a "entra entera"); en el telefono, un tamaño comodo de leer de cerca.
    const flowBase = width < 640 ? Math.max(basePx * 0.8, lo) : Math.max(lo, floor);
    const px = flowBase * scale;
    const colPx = longest * charEm * px;
    const gapPx = gapEm * px;
    const cols = Math.max(1, Math.floor((width + gapPx) / (colPx + gapPx)));
    setLayout({ key: measuredKey, mode: 'flow', px, cols, wrap: cols === 1 && colPx > width, keep: true });
  }, [basePx, scale, longest]);

  // Cualquier cambio vuelve a medir: primero se dibuja sin cortar lineas, se decide y se dibuja
  // (todo antes de pintar, asi que no se ve el paso intermedio).
  const key = JSON.stringify([transpose, showChords, body.length, height, scale, basePx, box, resizeTick, collapsed ? [...collapsed] : null]);
  const measuring = !layout || layout.key !== key;

  useLayoutEffect(() => {
    if (measuring) decide(key);
  }, [measuring, decide, key]);

  useLayoutEffect(() => {
    measureBox();
    // Solo al montar; despues lo hace el resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let last = window.innerWidth;
    let lastH = window.innerHeight;
    const onResize = () => {
      if (window.innerWidth === last && Math.abs(window.innerHeight - lastH) < 80) return; // la barra del navegador del telefono
      last = window.innerWidth;
      lastH = window.innerHeight;
      measureBox();
      setResizeTick((t) => t + 1);
    };
    window.addEventListener('resize', onResize);
    document.fonts?.ready?.then(() => setResizeTick((t) => t + 1));
    return () => window.removeEventListener('resize', onResize);
  }, [measureBox]);

  const flow = !measuring && layout.mode === 'flow';
  const sheetStyle = measuring
    ? { flex: '1 1 0', minHeight: 0, columnWidth: `${longest * charEm}em`, columnGap: `${gapEm}em`, columnFill: 'auto', overflow: 'hidden' }
    : flow
      ? {
          '--sheet-size': `${layout.px / 16}rem`,
          columnCount: layout.cols,
          columnGap: `${gapEm}em`,
          columnFill: 'balance',
          columnRule: layout.cols > 1 ? '1px solid var(--border)' : undefined,
        }
      : {
          '--sheet-size': `${layout.px / 16}rem`,
          flex: '1 1 0',
          minHeight: 0,
          columnWidth: `${longest * charEm}em`,
          columnGap: `${gapEm}em`,
          columnFill: 'auto',
          columnRule: '1px solid var(--border)',
          overflow: 'hidden',
        };

  return (
    <div ref={anchor}>
      <div style={{ ...(flow ? {} : { height }), ...(box ?? {}) }} className="flex flex-col">
        {toolbar.length ? (
          // Una fila donde entra; en el telefono, dos por dos y sin rotulos (todo a la vista).
          <div className="no-print mb-2 grid shrink-0 grid-cols-2 place-items-center gap-1.5 rounded-xl border border-border bg-secondary/40 p-1.5 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-5 sm:px-3">
            {toolbar.map(({ label, control }) => (
              <div key={label} className="flex min-w-0 items-center gap-2">
                <span className="hidden text-[11px] font-medium tracking-wider text-muted-foreground uppercase sm:inline">{label}</span>
                {control}
              </div>
            ))}
          </div>
        ) : null}
        <SheetView
          body={body}
          transpose={transpose}
          showChords={showChords}
          showLyrics
          columns
          columnsWrap={Boolean(flow && layout.wrap)}
          onChord={onChord}
          sheetRef={sheet}
          sheetStyle={sheetStyle}
          tabScale={tabScale}
          keepSections={!measuring && layout.keep}
          collapsed={collapsed}
          onToggleSection={onToggleSection}
          activeSection={activeSection}
        />
      </div>
    </div>
  );
}
