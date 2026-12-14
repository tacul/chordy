import { sessionFor } from '@/lib/session';
import { offlineSongs } from '@/lib/songs';
import { getSetting } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The library's songs as JSON, with their sheets, for the copy a device keeps for use with no
// connection. `ids` is every song in scope (so the device can drop what was deleted or un-starred);
// `songs` only those changed after `since`.
export async function GET(request) {
  const session = await sessionFor(request);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') === 'favourites' ? 'favourites' : 'all';
  const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
  const data = offlineSongs(userId, { scope, since });
  let layout = null;
  try { layout = JSON.parse(getSetting(userId, 'ui.list') || 'null'); } catch {}
  return Response.json({ ...data, notation: getSetting(userId, 'ui.notation'), accidental: getSetting(userId, 'ui.accidental'), layout, folds: getSetting(userId, 'ui.folds') }, { headers: { 'Cache-Control': 'no-store' } });
}
