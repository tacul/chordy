'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, ClipboardPaste, FileUp, FolderUp, Link2, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BackLink, PageBar } from '@/components/back-link';
import { Page } from '@/components/page';
import { SongEditor } from '@/components/song-editor';
import { detectFormat } from '@/lib/sheet/detect';
import { chordproToText } from '@/lib/sheet/chordpro-to-text';

// A run of tabs becomes spaces once, here, so the editor shows exactly what will be
// stored. Eight columns is the conventional tab stop for chord sheets.
function expandTabs(text) {
  return text
    .split('\n')
    .map((line) => {
      let out = '';
      for (const char of line) {
        if (char === '\t') out = out.padEnd(out.length + (8 - (out.length % 8)));
        else out += char;
      }
      return out;
    })
    .join('\n');
}

// Archivos y direcciones: los convierte el importador del servidor (/api/import).
const ACCEPT = '.docx,.doc,.txt,.text,.cho,.chopro,.chordpro,.crd,.pro,.pdf,.html,.htm,.mht,.mhtml,.rtf,.url,.tab';

// Subir carpeta: se mandan solo los archivos que el importador puede leer, en tandas que respetan
// los limites del servidor (50 archivos, 15 MB c/u, 100 MB por pedido). Los de una misma carpeta
// quedan juntos en la tanda, porque el importador agrupa las copias de una cancion dentro de un pedido.
const EXTENSIONS = new Set(ACCEPT.split(',').map((e) => e.trim().toLowerCase()));
const BATCH_FILES = 40;
const BATCH_BYTES = 60 * 1024 * 1024;
const FILE_LIMIT = 15 * 1024 * 1024;
const relativePath = (f) => f.webkitRelativePath || f.name;

export function planFolder(list) {
  const usable = [];
  const ignored = { unsupported: 0, hidden: 0, tooBig: [] };
  for (const f of list) {
    const path = relativePath(f);
    const dot = f.name.lastIndexOf('.');
    if (path.split('/').some((p) => p.startsWith('.'))) ignored.hidden += 1;
    else if (dot < 0 || !EXTENSIONS.has(f.name.slice(dot).toLowerCase())) ignored.unsupported += 1;
    else if (f.size > FILE_LIMIT) ignored.tooBig.push(path);
    else usable.push(f);
  }
  usable.sort((a, b) => relativePath(a).localeCompare(relativePath(b), undefined, { numeric: true }));
  const batches = [];
  let current = [];
  let bytes = 0;
  for (const f of usable) {
    if (current.length && (current.length >= BATCH_FILES || bytes + f.size > BATCH_BYTES)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(f);
    bytes += f.size;
  }
  if (current.length) batches.push(current);
  return { batches, ignored, count: usable.length };
}

// Una pasada por cada tanda; junta los resultados como si hubiera sido un solo pedido.
async function callBatches(batches, { mode, tag, onProgress }) {
  const total = { songs: [], skipped: [], saved: 0 };
  for (const [i, files] of batches.entries()) {
    onProgress?.(i + 1, batches.length);
    let data;
    try {
      data = await callImport({ files, mode, tag });
    } catch (e) {
      throw new Error(`Tanda ${i + 1} de ${batches.length}: ${e.message}`);
    }
    total.songs.push(...data.songs);
    total.skipped.push(...data.skipped);
    total.saved += data.saved ?? 0;
  }
  return total;
}

async function callImport({ files = [], url = '', mode = 'preview', tag = '' }) {
  const form = new FormData();
  form.set('mode', mode);
  if (url) form.set('url', url);
  if (tag) form.set('tag', tag);
  for (const f of files) {
    form.append('files', f, f.name);
    form.append('mtimes', String(f.lastModified ?? ''));
    form.append('paths', f.webkitRelativePath || '');
  }
  const res = await fetch('/api/import', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({ error: `Error ${res.status}` }));
  if (!res.ok || data.error) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function BatchReview({ batches, result, ignored, onCancel }) {
  const files = batches.flat();
  const [progress, setProgress] = useState(null);
  const [tag, setTag] = useState('importado');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);
  const shown = saved ?? result;
  const toImport = shown.songs.filter((s) => s.action === 'importar');
  const existing = shown.songs.filter((s) => s.action === 'ya existe');
  const dups = shown.songs.filter((s) => s.action === 'duplicado');

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      setSaved(await callBatches(batches, { mode: 'save', tag, onProgress: (i, n) => setProgress(n > 1 ? `Tanda ${i} de ${n}` : null) }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page className="space-y-4 pt-0">
      <PageBar>
        {saved ? <BackLink href="/" label="Songs" className="mr-auto" /> : <BackLink href="/songs/new" label="Add a song" className="mr-auto" onClick={(e) => { e.preventDefault(); onCancel(); }} />}
        {saved ? null : (
          <Button type="button" className="h-10 rounded-xl px-5" disabled={busy || toImport.length === 0} onClick={save}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {busy ? `Guardando… ${progress ?? ''}` : `Guardar ${toImport.length} ${toImport.length === 1 ? 'cancion' : 'canciones'}`}
          </Button>
        )}
      </PageBar>

      <div className="space-y-1">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">{saved ? `Se guardaron ${saved.saved}` : `${files.length} archivos`}</h1>
        <p className="text-muted-foreground">
          {toImport.length} para {saved ? 'abrir' : 'importar'}
          {existing.length ? `, ${existing.length} que ya tenias` : ''}
          {dups.length ? `, ${dups.length} repetidas entre los archivos` : ''}
          {shown.skipped.length ? `, ${shown.skipped.length} que no son canciones o no se pudieron leer` : ''}.
        </p>
      </div>

      {ignored && (ignored.unsupported || ignored.hidden || ignored.tooBig.length) ? (
        <p className="text-xs text-muted-foreground">
          De la carpeta se dejaron afuera {ignored.unsupported} archivos de otro tipo{ignored.hidden ? `, ${ignored.hidden} ocultos` : ''}
          {ignored.tooBig.length ? `, y ${ignored.tooBig.length} de mas de 15 MB (${ignored.tooBig.slice(0, 3).join(', ')}${ignored.tooBig.length > 3 ? '…' : ''})` : ''}.
        </p>
      ) : null}

      {saved ? null : (
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Etiqueta</span>
          <Input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={40} className="h-9 max-w-48 rounded-lg" placeholder="(ninguna)" />
        </label>
      )}

      {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}

      <ul className="divide-y divide-border rounded-xl border border-border">
        {toImport.map((s, i) => (
          <li key={i} className="p-3">
            <div className="font-medium">
              {s.savedId ? <Link href={`/songs/${s.savedId}`} className="underline-offset-4 hover:underline">{s.title}</Link> : s.title}
              <span className="font-normal text-muted-foreground">{s.artist ? ` · ${s.artist}` : ''}{s.songKey ? ` · ${s.songKey}` : ''}</span>
            </div>
            <div className="text-xs text-muted-foreground">{s.label}</div>
            {s.warnings.length ? (
              <div className="mt-1 flex items-start gap-1.5 text-xs text-brand"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{s.warnings.join('; ')}</div>
            ) : null}
          </li>
        ))}
      </ul>

      {existing.length + dups.length + shown.skipped.length ? (
        <details className="rounded-xl border border-border p-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Lo que no se importa</summary>
          <ul className="mt-2 space-y-1">
            {existing.map((s, i) => <li key={`e${i}`}><b>{s.title}</b>: ya esta en Chordy+ ({s.label})</li>)}
            {dups.map((s, i) => <li key={`d${i}`}><b>{s.title}</b>: copia de {s.dupOf}</li>)}
            {shown.skipped.map((s, i) => <li key={`s${i}`}><b>{s.label}</b>: {s.reason}</li>)}
          </ul>
        </details>
      ) : null}
    </Page>
  );
}

export function SongImport({ allTags, shapes }) {
  const [paste, setPaste] = useState('');
  const [imported, setImported] = useState(null);
  const [batch, setBatch] = useState(null);
  const [showUrl, setShowUrl] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const fileInput = useRef(null);
  const folderInput = useRef(null);
  const [progress, setProgress] = useState(null);

  if (imported) {
    return <SongEditor initial={imported.initial} allTags={allTags} converted={imported.converted} shapes={shapes} />;
  }
  if (batch) return <BatchReview batches={batch.batches} result={batch.result} ignored={batch.ignored} onCancel={() => setBatch(null)} />;

  // Una sola cancion: se abre en el editor para revisarla antes de crearla.
  const openOne = (result) => {
    const song = result.songs.find((s) => s.action === 'importar') ?? result.songs[0];
    if (!song) {
      setError(result.skipped[0] ? `No se pudo importar: ${result.skipped[0].reason}.` : 'No se encontro ninguna cancion.');
      return;
    }
    const warnings = [...song.warnings];
    if (song.action === 'ya existe') warnings.unshift('Ya tenes una cancion con este titulo y artista.');
    setImported({
      converted: { origin: song.origin, warnings },
      initial: {
        title: song.title,
        artist: song.artist ?? '',
        songKey: song.songKey ?? '',
        capo: song.capo ?? '',
        bpm: song.bpm ?? '',
        mediaUrl: song.mediaUrl ?? '',
        tutorialUrl: song.tutorialUrl ?? '',
        year: song.year ?? '',
        language: song.language ?? '',
        body: song.body,
        sourceText: song.sourceText,
        sourceFormat: 'text',
        tags: [],
      },
    });
  };

  const fromFiles = async (event) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await callImport({ files });
      if (files.length === 1) openOne(result);
      else setBatch({ batches: [files], result, ignored: null });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const fromFolder = async (event) => {
    const list = [...(event.target.files ?? [])];
    event.target.value = '';
    if (list.length === 0) return;
    const plan = planFolder(list);
    if (plan.count === 0) {
      setError('La carpeta no tiene archivos que se puedan importar (Word, PDF, texto, ChordPro, paginas guardadas o accesos directos).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await callBatches(plan.batches, { mode: 'preview', tag: '', onProgress: (i, n) => setProgress(`Leyendo tanda ${i} de ${n}`) });
      setBatch({ batches: plan.batches, result, ignored: plan.ignored });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const fromUrl = async () => {
    setBusy(true);
    setError(null);
    try {
      openOne(await callImport({ url: url.trim() }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handle = () => {
    const source = paste.replace(/\r\n?/g, '\n');
    const format = detectFormat(source);
    const expanded = expandTabs(source);

    const { body, meta } = format === 'chordpro' ? chordproToText(expanded) : { body: expanded, meta: {} };

    setImported({
      converted: format === 'chordpro',
      initial: {
        ...meta,
        body,
        sourceText: source,
        sourceFormat: format,
        tags: [],
      },
    });
  };

  const pasteFromClipboard = async () => {
    try {
      setPaste(await navigator.clipboard.readText());
    } catch {
      // Refused or unsupported; the box still takes a long-press paste.
    }
  };

  return (
    <>
      <Page className="space-y-4 pt-0">
        <PageBar>
          <BackLink href="/" label="Songs" className="mr-auto" />
          <Button type="button" className="h-10 rounded-xl px-5" onClick={handle} disabled={paste.trim() === ''}>
            Continue
            <ArrowRight className="size-4" />
          </Button>
        </PageBar>

        <div className="space-y-1">
          <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Add a song</h1>
          <p className="text-muted-foreground">
            Paste a chord sheet from anywhere. Chords over lyrics and ChordPro both work, and you check the result
            before anything is saved.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input ref={fileInput} type="file" multiple accept={ACCEPT} className="hidden" onChange={fromFiles} />
          <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={busy} onClick={() => fileInput.current?.click()}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <FileUp className="size-4" />}
            Subir archivos
          </Button>
          <input ref={folderInput} type="file" multiple webkitdirectory="" className="hidden" onChange={fromFolder} />
          <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={busy} onClick={() => folderInput.current?.click()}>
            <FolderUp className="size-4" />
            Subir carpeta
          </Button>
          <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={busy} onClick={() => setShowUrl((v) => !v)}>
            <Link2 className="size-4" />
            Desde una URL
          </Button>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          Word, PDF, texto, ChordPro, paginas guardadas o accesos directos. «Subir carpeta» recorre tambien las subcarpetas. Uno se abre para revisarlo; varios se muestran en una lista antes de guardar.
        </p>

        {showUrl ? (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim()) fromUrl(); }}>
            <Input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://tabs.ultimate-guitar.com/tab/..." className="h-10 rounded-xl" autoFocus />
            <Button type="submit" className="h-10 rounded-xl px-5" disabled={busy || !url.trim()}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
              Traer
            </Button>
          </form>
        ) : null}

        {busy ? <p className="text-sm text-muted-foreground">{progress ?? 'Convirtiendo… (las paginas web pueden tardar unos segundos)'}</p> : null}
        {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}

        <div className="relative">
          <textarea
            value={paste}
            onChange={(event) => setPaste(event.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            aria-label="Pasted chord sheet"
            placeholder={'[Verse 1]\nG                  D\nSomewhere over the rainbow'}
            className="block h-[65dvh] min-h-96 w-full resize-y rounded-xl border border-input bg-card p-4 font-mono text-base whitespace-pre placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:text-[0.9375rem]"
          />
          {paste === '' ? (
            <Button
              type="button"
              variant="outline"
              className="absolute right-3 bottom-3 h-11 rounded-xl"
              onClick={pasteFromClipboard}
            >
              <ClipboardPaste className="size-4" />
              Paste
            </Button>
          ) : null}
        </div>
      </Page>
    </>
  );
}
