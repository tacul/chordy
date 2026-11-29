import { requireUserId } from '@/lib/session';
import { listSetlists } from '@/lib/setlists';
import { Page } from '@/components/page';
import { SetlistsList } from '@/components/setlists-list';

export const metadata = { title: 'Setlists' };
export const dynamic = 'force-dynamic';

export default async function SetlistsPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <SetlistsList setlists={listSetlists(userId)} />
    </Page>
  );
}
