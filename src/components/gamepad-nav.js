'use client';

import { useEffect, useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { HELP_EVENT } from '@/components/keyboard-nav';

// The pad does what the keyboard does: it presses the same keys, so every shortcut, the arrow-key
// navigation included, works the same way from the couch. Pads that report the "standard" layout
// (Xbox, PlayStation, Switch, most generic ones) get all of it; others get the D-pad or left stick,
// and the first four buttons.
const FIRST_REPEAT = 380;
const REPEAT = 120;
const STICK = 0.55;
const DEAD = 0.18;

const BUTTON = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, select: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };

function pressed(pad, index) {
  const button = pad.buttons[index];
  return Boolean(button && (button.pressed || button.value > 0.6));
}

/** Direction held on the D-pad or the left stick, as [dx, dy]. */
function direction(pad) {
  let dx = 0;
  let dy = 0;
  if (pad.mapping === 'standard' || pad.buttons.length > 15) {
    dx = (pressed(pad, BUTTON.right) ? 1 : 0) - (pressed(pad, BUTTON.left) ? 1 : 0);
    dy = (pressed(pad, BUTTON.down) ? 1 : 0) - (pressed(pad, BUTTON.up) ? 1 : 0);
  } else {
    // Generic pads put the D-pad on a pair of axes, or on one "hat" axis.
    const [, , , , , , hx = 0, hy = 0] = pad.axes;
    if (pad.axes.length >= 8 && (Math.abs(hx) > 0.5 || Math.abs(hy) > 0.5)) {
      dx = Math.sign(Math.abs(hx) > 0.5 ? hx : 0);
      dy = Math.sign(Math.abs(hy) > 0.5 ? hy : 0);
    } else if (pad.axes.length >= 10 && pad.axes[9] < 1.2) {
      const hat = Math.round((pad.axes[9] + 1) * 3.5); // 0 up, 1 up-right, 2 right … 7 up-left
      [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]][hat]?.forEach((v, i) => (i ? (dy = v) : (dx = v)));
    }
  }
  if (!dx && !dy) {
    const [x = 0, y = 0] = pad.axes;
    if (Math.abs(x) > STICK || Math.abs(y) > STICK) {
      if (Math.abs(x) > Math.abs(y)) dx = Math.sign(x);
      else dy = Math.sign(y);
    }
  }
  return [dx, dy];
}

const onSongPage = () => Boolean(document.querySelector('[data-song-page]'));
const dialogOpen = () => Boolean(document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"]'));
const idle = () => !document.activeElement || document.activeElement === document.body;
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable;

function press(key, target = document.activeElement || document.body) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}
// Letter shortcuts are sent from the page itself, so a focused button does not swallow them.
const shortcut = (key) => {
  if (!typing()) press(key, document.body);
};

function activate() {
  const active = document.activeElement;
  if (active && active !== document.body) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) && active.type !== 'checkbox') return;
    active.click();
    return;
  }
  if (onSongPage()) {
    shortcut(' ');
    return;
  }
  // Nothing focused in the library: start on the song you were last in, or the first one.
  const row = document.querySelector('[data-last] a[href], tbody tr a[href], ul li a[href^="/songs/"]');
  if (row) row.focus();
  else press('ArrowDown');
}

function back() {
  if (dialogOpen()) return press('Escape');
  if (onSongPage()) return idle() ? press('Backspace', document.body) : press('Escape');
  if (!idle()) return press('Escape');
  if (location.pathname === '/' && new URLSearchParams(location.search).get('artist')) return press('Backspace', document.body);
  if (location.pathname !== '/') history.back();
}

function move([dx, dy]) {
  press(dx ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp');
}

export function GamepadNav() {
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let frame = 0;
    let running = false;
    const held = new Map(); // pad index -> { buttons: Set, dir: [dx, dy], next: ms }

    const tick = (now) => {
      const pads = [...(navigator.getGamepads?.() ?? [])].filter(Boolean);
      if (pads.length === 0) {
        running = false;
        return;
      }
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        for (const pad of pads) {
          const state = held.get(pad.index) ?? { buttons: new Set(), dir: [0, 0], next: 0 };
          held.set(pad.index, state);

          const down = new Set(pad.buttons.map((_, i) => i).filter((i) => pressed(pad, i)));
          const fresh = (i) => down.has(i) && !state.buttons.has(i);
          const song = onSongPage();
          const open = dialogOpen();

          if (fresh(BUTTON.a)) activate();
          if (fresh(BUTTON.b)) back();
          if (fresh(BUTTON.x)) shortcut(song ? 's' : '/');
          if (fresh(BUTTON.y)) shortcut(song ? 'b' : 'n');
          if (fresh(BUTTON.select)) press('?', document.body);
          if (fresh(BUTTON.start)) shortcut(' ');
          if (!song || open) {
            // In a list the shoulder buttons page through the songs, like PageUp and PageDown.
            if (fresh(BUTTON.lb)) shortcut('PageUp');
            if (fresh(BUTTON.rb)) shortcut('PageDown');
          }
          if (song && !open) {
            if (fresh(BUTTON.lb)) press('MediaTrackPrevious', document.body);
            if (fresh(BUTTON.rb)) press('MediaTrackNext', document.body);
            if (fresh(BUTTON.lt)) shortcut('-');
            if (fresh(BUTTON.rt)) shortcut('+');
          }
          state.buttons = down;

          const dir = direction(pad);
          const held_ = dir[0] !== 0 || dir[1] !== 0;
          const changed = dir[0] !== state.dir[0] || dir[1] !== state.dir[1];
          if (held_ && (changed || now >= state.next)) {
            move(dir);
            state.next = now + (changed ? FIRST_REPEAT : REPEAT);
          }
          state.dir = dir;

          // The right stick scrolls the sheet (or any page), at the speed it is pushed.
          const sy = pad.mapping === 'standard' ? pad.axes[3] ?? 0 : 0;
          if (Math.abs(sy) > DEAD && !open) window.scrollBy(0, Math.sign(sy) * (Math.abs(sy) - DEAD) * 40);
        }
      }
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (running) return;
      running = true;
      frame = requestAnimationFrame(tick);
    };
    const onConnect = (event) => {
      setNotice(event.gamepad.id.replace(/\s*\(.*$/, '').slice(0, 40) || 'Gamepad');
      setTimeout(() => setNotice(null), 4500);
      start();
    };
    const onDisconnect = (event) => held.delete(event.gamepad.index);
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    // A pad that was plugged in before the page loaded is only reported after a press; look once anyway.
    if ([...(navigator.getGamepads?.() ?? [])].some(Boolean)) start();
    return () => {
      cancelAnimationFrame(frame);
      running = false;
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  if (!notice) return null;
  return (
    <div role="status" className="no-print fixed top-16 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm shadow-lg">
      <Gamepad2 className="size-4 shrink-0 text-brand" />
      <span className="truncate">{notice} connected — Select shows the buttons</span>
    </div>
  );
}
