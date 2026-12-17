import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PrepForm } from '@/components/prep-form';
export const metadata: Metadata = { title: 'Prep a new chat' };
export default function Page() {
  return (
    <Suspense fallback={<p>Opening your notebook…</p>}>
      <PrepForm />
    </Suspense>
  );
}
