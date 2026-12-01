// How long the offline screens take on this device, as the person using it feels it: from the tap to
// the screen painted. The last few are kept so Settings → Offline can show them.
const KEY = 'chordy.perf';
const starts = new Map();

/** `since` = a performance.now() value; 0 means "since the page began loading". */
export function perfStart(label, since = performance.now()) {
  starts.set(label, since);
}

export function perfEnd(label) {
  const began = starts.get(label);
  if (began == null) return;
  starts.delete(label);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const ms = Math.round(performance.now() - began);
    try {
      const list = JSON.parse(localStorage.getItem(KEY) || '[]');
      list.unshift({ label, ms, at: Date.now() });
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, 12)));
    } catch {}
  }));
}

export function perfLog() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
