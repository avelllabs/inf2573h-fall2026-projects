import type { Metadata } from 'next';
import { PersonDetail } from '@/components/people';
export const metadata: Metadata = { title: 'Relationship notebook' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PersonDetail id={id} />;
}
