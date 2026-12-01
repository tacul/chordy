import { compareText } from '@/lib/collate';
import { getSongOffline, listSongsOffline } from '@/lib/offline-store';
import { tokenizeSheet } from '@/lib/sheet/tokenize';
import { transposeSheet } from '@/lib/sheet/transpose';

/** A few timed steps of what opening a song does, to see which is slow on this device. */
export async function benchmark() {
  const rows = [];
  const time = async (label, work) => {
    const start = performance.now();
    const result = await work();
    rows.push([label, Math.round(performance.now() - start)]);
    return result;
  };
  await time('Plain JavaScript (3 million steps)', () => { let x = 0; for (let i = 0; i < 3e6; i += 1) x += Math.sqrt(i); return x; });
  const list = await time('Read the song list from the device', listSongsOffline);
  const first = list[0] ? await time('Read one sheet from the device', () => getSongOffline(list[0].id)) : null;
  const titles = list.map((s) => s.title);
  await time(`Sort ${titles.length} titles`, () => [...titles].sort(compareText));
  await time('Sort 300 titles the way it was done before', () => titles.slice(0, 300).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
  if (first) await time('Read a sheet’s chords and lyrics ×20', () => { for (let i = 0; i < 20; i += 1) transposeSheet(tokenizeSheet(first.body), 2); });
  await time('Draw 100 list rows', () => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:700px';
    for (let i = 0; i < 100; i += 1) {
      const row = document.createElement('div');
      row.innerHTML = '<span><b>Title of a song</b><i>Artist</i><u>Am</u><em>tag</em><s>date</s></span>';
      row.style.cssText = 'display:flex;gap:8px;padding:12px;border-bottom:1px solid #888';
      host.appendChild(row);
    }
    document.body.appendChild(host);
    host.getBoundingClientRect();
    document.body.removeChild(host);
  });
  return rows;
}
