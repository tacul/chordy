import { requireUserId } from '@/lib/session';
import { listRules } from '@/lib/tag-rules';
import { Page } from '@/components/page';
import { RulesView } from '@/components/rules-view';

export const metadata = { title: 'Smart tags' };
export const dynamic = 'force-dynamic';

export default async function RulesPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <RulesView rules={listRules(userId)} />
    </Page>
  );
}
