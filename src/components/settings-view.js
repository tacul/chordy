'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { probeOllamaAction, saveSettingsAction, testGeniusAction } from '@/app/settings/actions';
import { useStoredChoice } from '@/lib/hooks';
import { OfflineSettings } from '@/components/offline-settings';

function Section({ title, children, note }) {
  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      {children}
    </section>
  );
}

const Switch = ({ checked, onChange, children }) => (
  <label className="flex cursor-pointer items-start gap-2 text-sm">
    <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{children}</span>
  </label>
);

function Status({ result }) {
  if (!result) return null;
  return result.error ? (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" />{result.error}</p>
  ) : (
    <p role="status" className="flex items-start gap-1.5 text-sm text-green-600 dark:text-green-400"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{result.ok}</p>
  );
}

export function SettingsView({ settings }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [capoHint, setCapoHint] = useStoredChoice('chordy.capo.hint', 'on', ['on', 'off']);

  const [ollama, setOllama] = useState({
    enabled: settings['ollama.enabled'].value,
    url: settings['ollama.url'].value ?? '',
    model: settings['ollama.model'].value ?? '',
    restoreModel: settings['ollama.restoreModel'].value ?? '',
  });
  const [models, setModels] = useState([]);
  const [ollamaResult, setOllamaResult] = useState(null);

  const [gen, setGen] = useState({ enabled: settings['genius.enabled'].value, key: '' });
  const [genResult, setGenResult] = useState(null);

  const [services, setServices] = useState({ lrclib: settings['lrclib.enabled'].value, musicbrainz: settings['musicbrainz.enabled'].value });
  const [servicesResult, setServicesResult] = useState(null);
  const [trashDays, setTrashDays] = useState(settings['trash.days'].value);
  const [trashResult, setTrashResult] = useState(null);
  const [showContinue, setShowContinue] = useState(settings['ui.continue'].value);

  const save = (patch, setResult, done = 'Saved.') => start(async () => {
    const r = await saveSettingsAction(patch);
    setResult(r.error ? { error: r.error } : { ok: done });
    if (!r.error) setGen((prev) => ({ ...prev, key: '' }));
    router.refresh();
  });

  const probe = () => start(async () => {
    const r = await probeOllamaAction(ollama.url);
    if (r.error) { setModels([]); return setOllamaResult({ error: r.error }); }
    setModels(r.models);
    setOllamaResult({ ok: `Ollama ${r.version} answers. ${r.models.length} model${r.models.length === 1 ? '' : 's'} installed${r.models.some((m) => m === ollama.model || m === `${ollama.model}:latest`) ? '' : `; “${ollama.model}” is not one of them`}.` });
  });

  const genKeySaved = settings['genius.key'].saved;

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Settings</h1>
      <p className="text-sm text-muted-foreground">Your connections and preferences. Nothing here leaves your network except what each section says.</p>

      <Section
        title="Local model (Ollama)"
        note="A small language model on your own network that reads messy names (“Ask AI” in Review imports, and a second pass in Fill in artists). It only reads the song title, and two lyric lines to put spaces back in a title that lost them. Everything it says is a proposal you accept."
      >
        <Switch checked={ollama.enabled} onChange={(v) => setOllama({ ...ollama, enabled: v })}>Use the local model</Switch>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">Address {settings['ollama.url'].fromEnvironment ? '(currently from the server’s environment)' : ''}</span>
          <div className="flex gap-2">
            <Input value={ollama.url} onChange={(e) => setOllama({ ...ollama, url: e.target.value })} placeholder="http://192.168.0.220:11434" inputMode="url" className="h-10 rounded-lg" />
            <Button type="button" variant="outline" className="h-10 rounded-lg" disabled={pending || !ollama.url.trim()} onClick={probe}>Test</Button>
          </div>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm"><span className="text-muted-foreground">Model for names</span>
            <Input value={ollama.model} onChange={(e) => setOllama({ ...ollama, model: e.target.value })} list="ollama-models" className="h-10 rounded-lg" /></label>
          <label className="block space-y-1 text-sm"><span className="text-muted-foreground">Model for titles without spaces</span>
            <Input value={ollama.restoreModel} onChange={(e) => setOllama({ ...ollama, restoreModel: e.target.value })} list="ollama-models" className="h-10 rounded-lg" /></label>
        </div>
        <datalist id="ollama-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
        <Status result={ollamaResult} />
        <Button type="button" className="h-10 rounded-lg" disabled={pending} onClick={() => save({ 'ollama.enabled': ollama.enabled, 'ollama.url': ollama.url, 'ollama.model': ollama.model, 'ollama.restoreModel': ollama.restoreModel }, setOllamaResult)}>Save</Button>
        <p className="text-xs text-muted-foreground">The Ollama API has no password: keep it on your network, never on the internet. “Test” also fills the model lists.</p>
      </Section>

      <Section
        title="Search by lyrics (Genius)"
        note="For songs nothing else could name. Chordy+ sends 4–6 words from two different lyric lines (never the whole lyrics, never your list of songs) to the Genius API and gets back titles and artists, which it proposes for you to accept. It needs your own free token: on genius.com/api-clients create an API client, press “Generate Access Token” and paste the Client Access Token here."
      >
        <Switch checked={gen.enabled} onChange={(v) => setGen({ ...gen, enabled: v })}>Use Genius</Switch>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">Client Access Token {genKeySaved ? '· saved (stored encrypted; type a new one to replace it)' : settings['genius.key'].fromEnvironment ? '· set in the server’s environment' : '· not set'}</span>
          <Input type="password" autoComplete="off" value={gen.key} onChange={(e) => setGen({ ...gen, key: e.target.value })} placeholder={genKeySaved ? '••••••••' : 'paste your token'} className="h-10 rounded-lg" />
        </label>
        <Status result={genResult} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-10 rounded-lg" disabled={pending} onClick={() => save({ 'genius.enabled': gen.enabled, 'genius.key': gen.key || undefined }, setGenResult, gen.key ? 'Saved. The token is stored encrypted and is not shown again.' : 'Saved.')}>Save</Button>
          <Button type="button" variant="outline" className="h-10 rounded-lg" disabled={pending || (!gen.key && !genKeySaved && !settings['genius.key'].fromEnvironment)}
            onClick={() => start(async () => { const r = await testGeniusAction(gen.key); setGenResult(r.error ? { error: r.error } : { ok: r.ok }); })}>Test the token</Button>
          {genKeySaved ? <Button type="button" variant="ghost" className="h-10 rounded-lg text-destructive" disabled={pending} onClick={() => { if (window.confirm('Remove the saved token?')) save({ 'genius.key': null }, setGenResult, 'Token removed.'); }}>Remove the token</Button> : null}
        </div>
        <p className="text-xs text-muted-foreground">The token is stored encrypted with a secret of this server; if that secret ever changes you will need to paste it again. “Test the token” makes one request and also checks that Genius really finds a song from a line of its lyrics.</p>
      </Section>

      <Section title="Other services" note="What Chordy+ may look up outside your network. Both receive only artist and title, never lyrics.">
        <Switch checked={services.lrclib} onChange={(v) => setServices({ ...services, lrclib: v })}>
          <b>LRCLIB</b>, an open lyrics service, to propose artists in <i>Fill in artists</i> (sends the cleaned title).
        </Switch>
        <Switch checked={services.musicbrainz} onChange={(v) => setServices({ ...services, musicbrainz: v })}>
          <b>MusicBrainz</b> to fill in country and year automatically for songs with an artist (sends artist and title, one request per second, in the background).
        </Switch>
        <Status result={servicesResult} />
        <Button type="button" className="h-10 rounded-lg" disabled={pending} onClick={() => save({ 'lrclib.enabled': services.lrclib, 'musicbrainz.enabled': services.musicbrainz }, setServicesResult)}>Save</Button>
      </Section>

      <OfflineSettings />

      <Section title="Library">
        <label className="flex flex-wrap items-center gap-2 text-sm">
          Keep deleted songs in the trash for
          <Input type="number" min={1} max={365} value={trashDays} onChange={(e) => setTrashDays(e.target.value)} className="h-9 w-20 rounded-lg" />
          days
        </label>
        <Switch checked={showContinue} onChange={setShowContinue}>Show “Continue playing” on top of the library</Switch>
        <Status result={trashResult} />
        <Button type="button" className="h-10 rounded-lg" disabled={pending} onClick={() => save({ 'trash.days': Number(trashDays), 'ui.continue': showContinue }, setTrashResult)}>Save</Button>
        <div className="border-t border-border pt-3">
          <Switch checked={capoHint === 'on'} onChange={(v) => setCapoHint(v ? 'on' : 'off')}>Suggest a capo when the chords are mostly barre shapes (this browser only)</Switch>
        </div>
      </Section>
    </div>
  );
}
