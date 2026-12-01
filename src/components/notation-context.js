'use client';

import { createContext, useContext } from 'react';
import { chordLabel } from '@/lib/notation';

// Which chord notation the page shows; the song page sets it, everything else reads "american".
export const NotationContext = createContext('american');

export const useNotation = () => useContext(NotationContext);

/** A function that relabels a chord name for display. */
export function useChordLabel() {
  const notation = useContext(NotationContext);
  return (name) => chordLabel(name, notation);
}
