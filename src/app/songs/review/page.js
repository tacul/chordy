import { requireUserId } from '@/lib/session';
import { reviewSummary } from '@/lib/review';
import { llmConfigured } from '@/lib/llm-names';
import { Page } from '@/components/page';
import { ReviewView } from '@/components/review-view';

export const metadata = { title: 'Review imports' };
export const dynamic = 'force-dynamic';

export default async function ReviewPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <ReviewView initial={reviewSummary(userId)} ai={llmConfigured()} />
    </Page>
  );
}
