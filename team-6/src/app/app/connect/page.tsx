import type { Metadata } from 'next';
import { Connect } from '@/components/connect';
export const metadata: Metadata = { title: 'People' };
export default function Page() {
  return <Connect />;
}
