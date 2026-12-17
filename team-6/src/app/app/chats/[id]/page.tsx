import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ChatDetail } from '@/components/chat-detail';
export const metadata: Metadata = { title: 'Your conversation' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<p>Opening your conversation…</p>}>
      <ChatDetail key={id} id={id} />
    </Suspense>
  );
}
