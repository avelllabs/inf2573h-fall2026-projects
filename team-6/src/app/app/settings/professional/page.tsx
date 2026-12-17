import type { Metadata } from 'next';
import { ProfessionalImport } from '@/components/professional-import';
export const metadata: Metadata = { title: 'Professional background' };
export default function Page() {
  return <ProfessionalImport />;
}
