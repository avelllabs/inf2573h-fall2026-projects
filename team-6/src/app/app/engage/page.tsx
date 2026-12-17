import type { Metadata } from 'next';
import { Engage } from '@/components/engage';
export const metadata: Metadata = { title: 'Conversations' };
export default function Page() {
  return <Engage />;
}
