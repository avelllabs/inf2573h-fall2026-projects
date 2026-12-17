import type { Metadata } from 'next';
import { Settings } from '@/components/settings';
import { billingEnabled } from '@/lib/env';
export const metadata: Metadata = { title: 'Settings' };
export default function Page() {
  return <Settings billingEnabled={billingEnabled} />;
}
