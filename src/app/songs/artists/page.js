import { requireUserId } from '@/lib/session';
import { candidates } from '@/lib/artist-lookup';
import { llmConfigured } from '@/lib/llm-names';
import { Page } from '@/components/page';
import { ArtistsView } from '@/components/artists-view';

export const metadata = { title: 'Fill in artists' };
export const dynamic = 'force-dynamic';

export default async function ArtistsPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <ArtistsView songs={candidates(userId)} ai={llmConfigured()} />
    </Page>
  );
}
