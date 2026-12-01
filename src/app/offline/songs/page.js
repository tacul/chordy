import { OfflineSongs } from '@/components/offline-songs';

export const metadata = { title: 'Songs on this device' };

// Static on purpose: the service worker keeps this page and shows it when no other page can be
// reached; what it lists comes from the device.
export default function OfflineSongsPage() {
  return <OfflineSongs />;
}
