// The library's layout (sort, view, table columns, chosen tag), kept on the account. A plain route
// rather than a server action so it can be sent as the page is closing (fetch keepalive), which
// is when an installed app is most often left.
import { sessionFor } from '@/lib/session';
import { saveSettings } from '@/lib/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const word = (value, max) => (typeof value === 'string' && value.length <= max ? value : null);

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
  const clean = {
    sort: word(body?.sort, 20),
    view: word(body?.view, 20),
    columns: Array.isArray(body?.columns) ? body.columns.map((c) => word(c, 20)).filter(Boolean).slice(0, 14) : null,
    tag: word(body?.tag, 60),
    // A column the reader clicked on, with its direction.
    tableSort: word(body?.tableSort?.column, 20) && ['asc', 'desc'].includes(body.tableSort.dir) ? { column: body.tableSort.column, dir: body.tableSort.dir } : null,
  };
  const error = saveSettings(userId, { 'ui.list': JSON.stringify(clean) });
  return error ? Response.json({ error }, { status: 400 }) : Response.json({ ok: true });
}
