'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 px-6"
    >
      <h1 className="text-page-lg leading-none">A little pause.</h1>
      <p className="text-muted">
        We could not open this page. Your saved work is still in your circle.
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" asChild>
          <Link href="/app">Back home</Link>
        </Button>
        <Button onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
