'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { applyRulesAction, deleteRuleAction, previewRuleAction, saveRuleAction, toggleRuleAction } from '@/app/songs/tools-actions';

const FIELDS = {
  year: { label: 'Year', ops: ['=', '<', '>', '<=', '>='], hint: '1990' },
  country: { label: 'Country', ops: ['is', 'is not'], hint: 'AR' },
  language: { label: 'Language', ops: ['is', 'is not'], hint: 'es' },
  artist: { label: 'Artist', ops: ['is', 'is not', 'contains', 'starts with'], hint: 'Spinetta' },
  title: { label: 'Title', ops: ['contains', 'starts with', 'is'], hint: 'live' },
  songKey: { label: 'Key', ops: ['is', 'is not'], hint: 'Am' },
  capo: { label: 'Capo', ops: ['=', '<', '>', '<=', '>='], hint: '2' },
  favourite: { label: 'Favourite', ops: ['is'], hint: 'yes' },
  tag: { label: 'Tags', ops: ['has', 'has not'], hint: 'importado' },
  added: { label: 'Date added', ops: ['before', 'after'], hint: '2024-01-01' },
};

const blank = () => ({ field: 'year', op: '<', value: '' });
const describe = (c) => `${FIELDS[c.field]?.label ?? c.field} ${c.op} ${c.value}`;

export function RulesView({ rules }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tag, setTag] = useState('');
  const [conditions, setConditions] = useState([blank()]);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState(null);

  const ready = tag.trim() && conditions.every((c) => String(c.value).trim() !== '');
  const key = JSON.stringify({ tag, conditions });

  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => previewRuleAction({ tag, conditions }).then((r) => setPreview({ key, ...r })), 350);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  const setCondition = (i, patch) => setConditions((prev) => prev.map((c, j) => {
    if (j !== i) return c;
    const next = { ...c, ...patch };
    if (patch.field && !FIELDS[patch.field].ops.includes(next.op)) next.op = FIELDS[patch.field].ops[0];
    return next;
  }));

  const save = () => start(async () => {
    const r = await saveRuleAction({ tag, conditions });
    if (r.error) return setMessage(r.error);
    setMessage(`Rule saved. ${r.added} tag${r.added === 1 ? '' : 's'} added now.`);
    setTag(''); setConditions([blank()]); setPreview(null);
    router.refresh();
  });

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Smart tags</h1>
      <p className="text-sm text-muted-foreground">A rule adds a tag to every song that matches all its conditions, now and whenever a song is added or changed. Rules only add tags, they never remove one.</p>

      {message ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{message}</p> : null}

      <section className="space-y-3 rounded-xl border border-border p-3">
        <h2 className="text-sm font-medium">New rule</h2>
        {conditions.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <span className="w-10 text-xs text-muted-foreground">{i === 0 ? 'When' : 'and'}</span>
            <select value={c.field} onChange={(e) => setCondition(i, { field: e.target.value })} aria-label="Field" className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
              {Object.entries(FIELDS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select>
            <select value={c.op} onChange={(e) => setCondition(i, { op: e.target.value })} aria-label="Operator" className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
              {FIELDS[c.field].ops.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <Input value={c.value} onChange={(e) => setCondition(i, { value: e.target.value })} placeholder={FIELDS[c.field].hint} aria-label="Value" className="h-9 w-40 rounded-lg" />
            {conditions.length > 1 ? <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remove condition" onClick={() => setConditions(conditions.filter((_, j) => j !== i))}><X className="size-4" /></Button> : null}
          </div>
        ))}
        {conditions.length < 3 ? <Button type="button" variant="ghost" size="sm" className="h-8" onClick={() => setConditions([...conditions, blank()])}><Plus className="size-4" />Add a condition</Button> : null}
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-10 text-xs text-muted-foreground">tag it</span>
          <Input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={40} placeholder="e.g. classics" aria-label="Tag to add" className="h-9 w-48 rounded-lg" />
          <Button type="button" className="h-9 rounded-lg" disabled={!ready || pending} onClick={save}>Save rule</Button>
        </div>
        {preview && preview.key === key ? (
          <p className="text-xs text-muted-foreground">Matches {preview.matching} song{preview.matching === 1 ? '' : 's'}; {preview.newlyTagged} would get the tag now{preview.sample.length ? ` (${preview.sample.join(', ')}${preview.newlyTagged > preview.sample.length ? '…' : ''})` : ''}.</p>
        ) : null}
      </section>

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium">Your rules</h2>
          <Button type="button" variant="outline" size="sm" className="ml-auto h-8 rounded-lg" disabled={pending || rules.length === 0}
            onClick={() => start(async () => { const r = await applyRulesAction(); setMessage(`${r.added} tag${r.added === 1 ? '' : 's'} added.`); router.refresh(); })}>Apply all now</Button>
        </div>
        {rules.length === 0 ? <p className="rounded-xl border border-dashed border-border py-6 text-center text-sm text-muted-foreground">No rules yet.</p> : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center gap-3 p-3 text-sm">
                <input type="checkbox" checked={r.enabled} aria-label={`Rule for ${r.tag} enabled`} onChange={(e) => start(async () => { await toggleRuleAction(r.id, e.target.checked); router.refresh(); })} />
                <span className="min-w-0 flex-1"><b>{r.tag}</b><span className="block text-xs text-muted-foreground">{r.conditions.map(describe).join(' and ')}</span></span>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Delete the rule for ${r.tag}`} onClick={() => start(async () => { await deleteRuleAction(r.id); router.refresh(); })}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
