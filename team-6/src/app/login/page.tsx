import type { Metadata } from 'next';
import { LoginForm } from '@/components/login-form';
import { demoAllowed, sampleAllowed, ssoProviders } from '@/lib/env';
import { teamUrl } from '@/lib/demo-email';
export const metadata: Metadata = {
  title: 'Log in',
  description: 'Log in to Grid or create an account.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/login' },
};
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; sample?: string }>;
}) {
  const { mode, sample } = await searchParams;
  return (
    <LoginForm
      demoAllowed={demoAllowed}
      sample={sampleAllowed && sample === '1'}
      sso={ssoProviders}
      teamUrl={teamUrl()}
      initialMode={mode === 'signup' ? 'signup' : 'login'}
    />
  );
}
