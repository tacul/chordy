// Folded song sections, kept per user: { songId: [bodyLength, ...lineIndexes] }. The body length
// guards against an edited sheet, whose line numbers no longer match.
export const MAX_FOLDED_SONGS = 300;

export function parseFolds(text) {
  try {
    const all = JSON.parse(text);
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

export const foldsOf = (text, songId) => parseFolds(text)[songId] ?? null;

/** Returns the new JSON text with one song's folds set (or removed when `value` is null). */
export function withFolds(text, songId, value) {
  const all = parseFolds(text);
  delete all[songId];
  if (value) all[songId] = value;
  const keys = Object.keys(all);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_FOLDED_SONGS))) delete all[key];
  return JSON.stringify(all);
}
