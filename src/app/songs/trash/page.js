import { requireUserId } from '@/lib/session';
import { listTrash } from '@/lib/trash';
import { Page } from '@/components/page';
import { TrashView } from '@/components/trash-view';

export const metadata = { title: 'Trash' };
export const dynamic = 'force-dynamic';

export default async function TrashPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <TrashView items={listTrash(userId)} />
    </Page>
  );
}
