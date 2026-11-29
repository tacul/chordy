'use client';

import { Guitar } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * One quiet line under the tools: "Easier with a capo on 3". Only shown when the chords are mostly
 * barre chords and a capo makes most of them open. It can be dismissed for good.
 */
export function CapoHint({ suggestion, applied, onApply, onUndo, onDismiss, onNever }) {
  if (applied) {
    return (
      <p className="no-print hide-in-stage flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
        <Guitar className="size-3.5" />
        Showing the shapes for a capo on {applied}; it sounds as written.
        <button type="button" className="underline" onClick={onUndo}>Undo</button>
      </p>
    );
  }
  if (!suggestion) return null;
  return (
    <p className="no-print hide-in-stage flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <Guitar className="size-3.5" />
      <span>
        Easier with a capo on <b className="font-semibold text-foreground">{suggestion.capo}</b>: {suggestion.shapes.slice(0, 5).join(' ')}{suggestion.shapes.length > 5 ? '…' : ''}
      </span>
      <Button type="button" variant="outline" size="sm" className="h-7 rounded-lg px-2 text-xs" onClick={onApply}>Show these shapes</Button>
      <button type="button" className="underline" onClick={onDismiss}>Not now</button>
      <button type="button" className="underline" onClick={onNever}>Don’t suggest</button>
    </p>
  );
}
