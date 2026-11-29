import { requireUserId } from '@/lib/session';
import { candidates } from '@/lib/artist-lookup';
import { llmReady } from '@/lib/llm-names';
import { getSetting, llmSettings } from '@/lib/settings';
import { Page } from '@/components/page';
import { ArtistsView } from '@/components/artists-view';

export const metadata = { title: 'Fill in artists' };
export const dynamic = 'force-dynamic';

export default async function ArtistsPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <ArtistsView songs={candidates(userId)} ai={llmReady(llmSettings(userId))} mxm={Boolean(getSetting(userId, 'musixmatch.key')) && getSetting(userId, 'musixmatch.enabled')} />
    </Page>
  );
}
