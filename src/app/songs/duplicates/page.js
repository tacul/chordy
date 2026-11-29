import { requireUserId } from '@/lib/session';
import { Page } from '@/components/page';
import { DuplicatesView } from '@/components/duplicates-view';

export const metadata = { title: 'Duplicates' };
export const dynamic = 'force-dynamic';

export default async function DuplicatesPage() {
  await requireUserId();
  return (
    <Page>
      <DuplicatesView />
    </Page>
  );
}
