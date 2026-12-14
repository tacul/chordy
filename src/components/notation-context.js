'use client';

import { createContext, useContext } from 'react';
import { chordLabel } from '@/lib/notation';

// Which chord notation the page shows; the song page sets it, everything else reads "american".
export const NotationContext = createContext('american');

export const useNotation = () => useContext(NotationContext);

// 'flat' or 'sharp' when the user fixed how black-key notes are written; null leaves the sheet as is.
export const AccidentalContext = createContext(null);

export const useAccidental = () => useContext(AccidentalContext);

/** A function that relabels a chord name for display. */
export function useChordLabel() {
  const notation = useContext(NotationContext);
  return (name) => chordLabel(name, notation);
}
