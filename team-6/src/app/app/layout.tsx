import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { identity } from '@/lib/supabase/server';
import { WorkspaceProvider } from '@/components/workspace';
import { AppShell } from '@/components/app-shell';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Your notebook',
  robots: { index: false, follow: false },
};
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await identity();
  if (!user) redirect('/login');
  return (
    <WorkspaceProvider>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
