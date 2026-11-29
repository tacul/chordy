import { sessionFor } from '@/lib/session';
import { exportSetlist } from '@/lib/setlists';

export const dynamic = 'force-dynamic';

// A whole setlist as JSON, with the sheets, to keep on the phone for use without a connection.
export async function GET(request, { params }) {
  const session = await sessionFor(request);
  if (!session?.user?.id) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const { id } = await params;
  const data = exportSetlist(session.user.id, id);
  if (!data) return Response.json({ error: 'No such setlist.' }, { status: 404 });
  return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
