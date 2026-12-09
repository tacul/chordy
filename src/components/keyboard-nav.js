'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { goBack } from '@/lib/back';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Anything can open the shortcuts sheet by dispatching this on `window`. */
export const HELP_EVENT = 'chordy:help';

const FOCUSABLE =
  'a[href], button, input, select, textarea, summary, [role="link"][tabindex], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])';
const DIRECTIONS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
// Fields where the arrow keys are the caret's, except up and down, which are free to leave the field.
const TEXT_TYPES = new Set(['text', 'search', 'email', 'url', 'password', 'tel']);
const OWN_ARROWS = new Set(['radio', 'range', 'number', 'date', 'time', 'datetime-local']);

function shown(el) {
  if (el.disabled || el.closest('[inert], [hidden], [aria-hidden="true"]')) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

/** The control the arrow key leads to: the nearest one in that direction, preferring the same row or column. */
export function neighbour(active, [dx, dy], scope = document) {
  const from = active.getBoundingClientRect();
  // In a song row, left and right stay on that line (title, artist); past its ends they do nothing,
  // rather than wandering to the nearest control on a neighbouring line.
  const row = dx ? active.closest('tbody tr, ul li') : null;
  if (row?.querySelector('a[href^="/songs/"]')) {
    const mid = from.left + from.width / 2;
    let beside = null;
    let nearest = Infinity;
    for (const el of row.querySelectorAll(FOCUSABLE)) {
      if (el === active || !shown(el)) continue;
      const r = el.getBoundingClientRect();
      // A row that is one big link holds the artist's name: right goes into it, left comes back out.
      let along = (r.left + r.width / 2 - mid) * dx;
      if (dx > 0 && active.contains(el)) along = 2;
      else if (dx < 0 && el.contains(active)) along = 2;
      else if (el.contains(active) || active.contains(el)) continue;
      if (along > 1 && along < nearest) {
        beside = el;
        nearest = along;
      }
    }
    return beside;
  }
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  let best = null;
  let bestCost = Infinity;
  for (const el of scope.querySelectorAll(FOCUSABLE)) {
    if (el === active) continue;
    // Going up or down, a control inside the current one (a name in a row) or around it is the same stop.
    if (dy && (el.contains(active) || active.contains(el))) continue;
    const r = el.getBoundingClientRect();
    const along = dx ? (r.left + r.width / 2 - cx) * dx : (r.top + r.height / 2 - cy) * dy;
    if (along <= 1) continue;
    const gap = dx ? (dx > 0 ? r.left - from.right : from.left - r.right) : dy > 0 ? r.top - from.bottom : from.top - r.bottom;
    const off = dx
      ? Math.max(0, r.top - from.bottom, from.top - r.bottom)
      : Math.max(0, r.left - from.right, from.left - r.right);
    const cost = Math.max(0, gap) + off * 3 + along * 0.01;
    if (cost >= bestCost) continue;
    if (!shown(el)) continue;
    best = el;
    bestCost = cost;
  }
  return best;
}

const JUMPS = new Set(['Home', 'End', 'PageUp', 'PageDown']);

/** One link per song row, in reading order: what Home, End, PageUp and PageDown step through. */
function songLinks(scope = document) {
  const seen = new Set();
  const links = [];
  for (const a of scope.querySelectorAll('a[href^="/songs/"]')) {
    if (!/^\/songs\/\d+(\?.*)?$/.test(a.getAttribute('href') ?? '')) continue;
    const row = a.closest('li, tr') ?? a;
    if (seen.has(row) || !shown(a)) continue;
    seen.add(row);
    links.push(a);
  }
  return links;
}

/** The song link a jump key leads to, counting from the one in focus (or the one last visited). */
export function jumpTarget(key, links, active) {
  if (links.length === 0) return null;
  if (key === 'Home') return links[0];
  if (key === 'End') return links[links.length - 1];
  const row = active?.closest?.('li, tr');
  let at = links.findIndex((a) => a === active || (row && a.closest('li, tr') === row));
  if (at < 0) at = links.findIndex((a) => a.closest('[data-last]') || a.hasAttribute('data-last'));
  // A page is what fits on screen, less one so the last row you saw stays in view.
  const page = Math.max(1, links.filter((a) => { const r = a.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; }).length - 1);
  if (at < 0) return key === 'PageUp' ? links[0] : links[Math.min(page, links.length - 1)];
  const next = at + (key === 'PageDown' ? page : -page);
  return links[Math.max(0, Math.min(links.length - 1, next))];
}

function firstOnScreen(scope = document) {
  for (const el of scope.querySelectorAll(FOCUSABLE)) {
    const r = el.getBoundingClientRect();
    if (r.bottom > 60 && r.top < window.innerHeight && shown(el)) return el;
  }
  return null;
}

const KEYS = [
  ['Everywhere', [
    ['↑ ↓ ← →', 'Move between controls'],
    ['Enter', 'Open or press the one in focus'],
    ['Home  End  PgUp  PgDn', 'First / last / a page up or down of the songs in a list'],
    ['Tab', 'Next control in reading order'],
    ['/', 'Search the library (or just start typing in a song list)'],
    ['Esc', 'Close, clear the search, let go of a control'],
    ['Backspace', 'Back to the library (from a song, or from an artist or tag page)'],
    ['?', 'This list'],
  ]],
  ['In a song', [
    ['← → ↑ ↓', 'Previous / next section'],
    ['Enter', 'Hide / show the highlighted section'],
    ['X', 'Hide / show all sections'],
    ['+  −', 'Transpose up / down'],
    ['0', 'Back to the written key'],
    [',  .', 'Smaller / larger text'],
    ['V', 'Normal or Fit view'],
    ['S', 'Songs list'],
    ['C  R  T', 'Chords, Versions, Tutorial rows'],
    ['M', 'Metronome settings'],
    ['E', 'Edit'],
    ['B', 'Favourite'],
    ['Space', 'Start / stop scrolling'],
    ['[  ]', 'Scroll slower / faster'],
    ['P', 'Metronome on / off'],
    ['F', 'Stage mode'],
    ['W', 'Keep the screen on'],
  ]],
  ['Gamepad (Xbox, PlayStation, most generic pads)', [
    ['D-pad', 'Move between controls; on a song, the arrows change section (the right stick scrolls)'],
    ['A', 'Press the control in focus; on a song, start / stop scrolling'],
    ['B', 'Back, close, let go of a control'],
    ['X', 'Search; on a song, the Songs list'],
    ['Y', 'Add a song; on a song, Favourite'],
    ['LB  RB', 'Previous / next song; in a song list, a page up / down'],
    ['LT  RT', 'Transpose down / up'],
    ['Start', 'Start / stop scrolling'],
    ['Select', 'This list'],
    ['Right stick', 'Scroll the page'],
  ]],
];

function Kbd({ children }) {
  return <kbd className="inline-flex min-w-7 justify-center rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-xs font-medium">{children}</kbd>;
}

export function KeyboardNav() {
  const router = useRouter();
  const pathname = usePathname();
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const toggle = () => setHelp((open) => !open);
    window.addEventListener(HELP_EVENT, toggle);
    return () => window.removeEventListener(HELP_EVENT, toggle);
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const typing = Boolean(active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)));
      const dialog = document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
      const open = Boolean(dialog);
      const onSong = Boolean(document.querySelector('[data-song-page]'));

      if (event.key === '?' && !typing) {
        event.preventDefault();
        setHelp((value) => !value);
        return;
      }
      if (document.querySelector('[role="menu"], [role="listbox"]')) return;

      // On a filtered library (one artist, one tag reached from a row), Backspace is Back.
      if (event.key === 'Backspace' && !typing && !open && !event.shiftKey && pathname === '/') {
        const query = new URLSearchParams(location.search);
        if (query.get('artist') || query.get('tag')) {
          event.preventDefault();
          goBack(router);
          return;
        }
      }

      // On any song list, typing starts a search: focus the box and let the key land in it.
      // (Keys with their own meaning, like / and ?, were handled above; the pad's synthetic keys
      // keep their shortcuts, and a song page keeps its single-letter shortcuts.)
      if (!typing && !open && !onSong && event.isTrusted && event.key.length === 1 && event.key !== ' ' && event.key !== '/') {
        const input = [...document.querySelectorAll('input[type="search"]')].find((el) => el.offsetParent !== null && !el.disabled);
        if (input) {
          input.focus();
          return;
        }
      }

      // Home, End, PageUp and PageDown move through the songs of a list, not the page: the focus
      // lands on a song, and the arrows carry on from there.
      if (JUMPS.has(event.key) && !typing && !event.shiftKey && (!onSong || open)) {
        const target = jumpTarget(event.key, songLinks(dialog ?? document), active);
        if (target) {
          event.preventDefault();
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          return;
        }
      }

      if (!typing && !open && !event.shiftKey) {
        if (event.key === '/') {
          const input = document.querySelector('input[type="search"]');
          if (input) {
            event.preventDefault();
            input.focus();
            input.select();
          }
          return;
        }
        // A typed key (not the pad's Y, which arrives as a synthetic 'n') belongs to the search box.
        if (event.key === 'n' && pathname === '/' && !event.isTrusted) {
          event.preventDefault();
          router.push('/songs/new');
          return;
        }
        // On a song, Escape lets go of a control, so the arrows turn the page again.
        if (event.key === 'Escape' && onSong && active && active !== document.body) {
          active.blur();
          return;
        }
      }

      const direction = DIRECTIONS[event.key];
      if (!direction || event.shiftKey) return;
      if (active?.tagName === 'TEXTAREA' || active?.tagName === 'SELECT' || active?.isContentEditable) return;
      if (active?.tagName === 'INPUT') {
        const type = active.type;
        if (OWN_ARROWS.has(type)) return;
        if (TEXT_TYPES.has(type) && direction[0] !== 0) return;
      }
      // On a song the arrows belong to the sheet (previous / next section) until a control has focus.
      const idle = !active || active === document.body;
      if (onSong && idle) return;

      const scope = dialog ?? document;
      // In the library with nothing in focus, down goes straight to the list: the song you were
      // last in, or the first one (not to the buttons above it).
      const listStart =
        idle && pathname === '/' && !dialog && direction[1] > 0
          ? [...scope.querySelectorAll('[data-last] a[href], tbody tr a[href], ul li a[href^="/songs/"]')].find(shown)
          : null;
      // Down from the search box goes straight to the list, not to the column headings in between.
      const fromSearch =
        !dialog && direction[1] > 0 && active?.matches?.('input[type="search"]') ? songLinks(scope)[0] ?? null : null;
      // And up from the first song comes back to it.
      const toSearch = (() => {
        if (dialog || direction[1] >= 0 || !active?.matches?.('a[href^="/songs/"]')) return null;
        const links = songLinks(scope);
        if (links[0] !== active) return null;
        return [...scope.querySelectorAll('input[type="search"]')].find(shown) ?? null;
      })();
      const target = fromSearch ?? toSearch ?? listStart ?? (idle ? firstOnScreen(scope) : neighbour(active, direction, scope));
      if (!target) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, pathname]);

  return (
    <Dialog open={help} onOpenChange={setHelp}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Everything can be reached from the keyboard.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {KEYS.map(([group, rows]) => (
            <section key={group} aria-label={group}>
              <h3 className="mb-2 text-xs font-medium tracking-wider text-muted-foreground uppercase">{group}</h3>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-sm">
                {rows.map(([keys, what]) => (
                  <div key={keys} className="contents">
                    <dt className="flex flex-wrap gap-1">
                      {keys.split(/\s{2,}|\s(?=[^\s])/).filter(Boolean).map((k) => <Kbd key={k}>{k}</Kbd>)}
                    </dt>
                    <dd className="text-muted-foreground">{what}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A quiet way to find the list. */
export function ShortcutsHint({ className }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(HELP_EVENT))} className={className}>
      Shortcuts <kbd className="ml-1 rounded border border-border px-1 font-mono text-xs">?</kbd>
    </button>
  );
}
