import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Not found' };

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <p className="text-5xl font-semibold tracking-tight text-muted-foreground">404</p>
      <h1 className="text-xl font-semibold">This page is not here</h1>
      <p className="text-sm text-muted-foreground">The link may be old, or the song may have been moved to the trash.</p>
      <Button asChild className="h-11 rounded-xl">
        <Link href="/">Back to your songs</Link>
      </Button>
    </main>
  );
}
