import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/brand';
export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 px-6">
      <Brand />
      <h1 className="text-page-lg leading-none">This page has turned.</h1>
      <p className="text-muted">The link may have moved. Your circle is still waiting.</p>
      <Button asChild>
        <Link href="/app">Back to Grid</Link>
      </Button>
    </main>
  );
}
