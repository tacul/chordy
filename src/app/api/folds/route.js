// Folded sections of one song, kept on the account. A plain route so it can be sent with keepalive.
import { sessionFor } from '@/lib/session';
import { getSetting, saveSettings } from '@/lib/settings';
import { withFolds } from '@/lib/folds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await sessionFor(request);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Unreadable request.' }, { status: 400 });
  }
  const songId = Number(body?.songId);
  const folds = body?.folds;
  const valid =
    folds === null ||
    (Array.isArray(folds) && folds.length >= 2 && folds.length <= 200 && folds.every((n) => Number.isInteger(n) && n >= 0));
  if (!Number.isInteger(songId) || songId <= 0 || !valid) return Response.json({ error: 'Invalid folds.' }, { status: 400 });

  const error = saveSettings(userId, { 'ui.folds': withFolds(getSetting(userId, 'ui.folds'), songId, folds) });
  return error ? Response.json({ error }, { status: 400 }) : Response.json({ ok: true });
}
