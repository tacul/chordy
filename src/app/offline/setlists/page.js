import { OfflineSetlists } from '@/components/offline-setlists';

export const metadata = { title: 'Setlists on this device' };

// Static on purpose: the service worker keeps this page, and the data comes from the device.
export default function OfflineSetlistsPage() {
  return <OfflineSetlists />;
}
