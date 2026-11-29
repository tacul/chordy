import { requireUserId } from '@/lib/session';
import { settingsForPage } from '@/lib/settings';
import { Page } from '@/components/page';
import { SettingsView } from '@/components/settings-view';

export const metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const userId = await requireUserId();
  return (
    <Page>
      <SettingsView settings={settingsForPage(userId)} />
    </Page>
  );
}
