import type { Metadata } from 'next';
import { Grow } from '@/components/grow';
export const metadata: Metadata = { title: 'Learn' };
export default function Page() {
  return <Grow />;
}
