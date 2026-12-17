'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingScreen } from './loading-screen';
import { openDemo } from './open-demo';

export function DemoOpener() {
  const router = useRouter();
  const [error, setError] = useState('');
  useEffect(() => {
    openDemo()
      .then((url) => {
        router.replace(url);
        router.refresh();
      })
      .catch((e) => setError((e as Error).message || 'The demo could not open.'));
  }, [router]);
  if (error)
    return (
      <main className="flex min-h-dvh items-center justify-center p-6 text-center">
        <p role="alert" className="text-body text-muted">
          {error}{' '}
          <a href="/login?sample=1" className="font-semibold text-accent">
            Try again
          </a>
        </p>
      </main>
    );
  return <LoadingScreen />;
}
