'use client';

import { useId, useState, useTransition } from 'react';
import { CircleCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BackLink, PageBar } from '@/components/back-link';
import { Page } from '@/components/page';
import { savePassword } from '@/app/auth-actions';

const field =
  'h-12 w-full rounded-xl border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function PasswordForm({ hasPassword }) {
  const id = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [problem, setProblem] = useState(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  const submit = (event) => {
    event.preventDefault();
    setProblem(null);
    if (next !== repeat) {
      setProblem('The two new passwords are different.');
      return;
    }
    startTransition(async () => {
      const result = await savePassword(current, next);
      if (result?.error) setProblem(result.error);
      else {
        setDone(true);
        setCurrent('');
        setNext('');
        setRepeat('');
      }
    });
  };

  return (
    <Page className="space-y-4 pt-0">
      <PageBar>
        <BackLink href="/" label="Songs" className="mr-auto" />
      </PageBar>
      <div className="space-y-1">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">{hasPassword || done ? 'Change password' : 'Set a password'}</h1>
        <p className="text-muted-foreground">
          With a password you sign in with your email and it, without waiting for a code. The code by email still works.
        </p>
      </div>

      {done ? (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-secondary p-3 text-sm">
          <CircleCheck className="size-4 shrink-0 text-brand" />
          Password saved. Next time, sign in with your email and this password.
        </p>
      ) : null}

      <form onSubmit={submit} noValidate className="max-w-md space-y-4">
        {hasPassword || done ? (
          <div className="space-y-2">
            <label htmlFor={`${id}-current`} className="block text-sm font-medium">Current password</label>
            <input id={`${id}-current`} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={field} />
          </div>
        ) : null}
        <div className="space-y-2">
          <label htmlFor={`${id}-new`} className="block text-sm font-medium">New password</label>
          <input id={`${id}-new`} type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={field} />
          <p className="text-xs text-muted-foreground">At least 8 characters.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-repeat`} className="block text-sm font-medium">Repeat the new password</label>
          <input id={`${id}-repeat`} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} className={field} />
        </div>
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        <Button type="submit" className="h-12 w-full rounded-xl text-base" disabled={pending || !next}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          Save password
        </Button>
      </form>
    </Page>
  );
}
