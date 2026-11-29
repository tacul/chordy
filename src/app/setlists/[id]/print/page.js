import { notFound } from 'next/navigation';
import { requireUserId } from '@/lib/session';
import { exportSetlist } from '@/lib/setlists';
import { PrintSetlist } from '@/components/print-setlist';

export const metadata = { title: 'Print setlist' };
export const dynamic = 'force-dynamic';

export default async function PrintSetlistPage({ params }) {
  const { id } = await params;
  const userId = await requireUserId();
  const setlist = exportSetlist(userId, id);
  if (!setlist) notFound();
  return <PrintSetlist setlist={setlist} />;
}
