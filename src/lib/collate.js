// One collator for the whole app. `a.localeCompare(b, undefined, options)` builds a new collator on
// every call, which is slow enough on a phone or tablet that sorting a library of 1,400 songs takes
// seconds (or, on some Android builds, much longer). This one is built once.
const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

export const compareText = (a, b) => collator.compare(a ?? '', b ?? '');
