'use client';

import { useEffect } from 'react';
import { syncOffline } from '@/lib/offline-sync';

/** Mounted for signed-in pages: refreshes the device's copy of the library now and then, quietly. */
export function OfflineSync() {
  useEffect(() => {
    const run = () => { syncOffline().catch(() => {}); };
    // Not while the page is still loading.
    const start = setTimeout(run, 4000);
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', run);
    return () => {
      clearTimeout(start);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', run);
    };
  }, []);
  return null;
}
