import type { Metadata } from 'next';
import { DemoOpener } from '@/components/demo-opener';
export const metadata: Metadata = {
  title: 'Opening the demo',
  robots: { index: false, follow: false },
};
/** The link in the demo email: signs in to the demo workspace and goes straight in. */
export default function Demo() {
  return <DemoOpener />;
}
