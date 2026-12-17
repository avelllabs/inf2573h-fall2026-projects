import { NextResponse } from 'next/server';
import { z } from 'zod';
import { demoAllowed, hasSupabase, sampleAllowed, siteUrl, ssoProviders } from '@/lib/env';
import { supabase } from '@/lib/supabase/server';
import { safeRequest } from '@/lib/security';
import { clearDemoSession, setDemoSession } from '@/lib/session';
async function accountId(email: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase())),
  );
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  // UUID v4 shape so it is accepted anywhere the demo id is validated.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export async function POST(req: Request) {
  try {
    safeRequest(req);
    const input = z
      .object({
        mode: z.enum([
          'demo',
          'sample',
          'login',
          'signup',
          'email',
          'google',
          'linkedin',
          'microsoft',
          'sso',
          'logout',
        ]),
        email: z.union([z.email(), z.literal('')]).optional(),
        password: z.string().max(200).optional(),
      })
      .parse(await req.json());
    if (input.mode === 'logout') {
      if (hasSupabase) await (await supabase()).auth.signOut();
      await clearDemoSession();
      return NextResponse.json({ ok: true });
    }
    // Sample workspace: any email and any password, even one character. Never a real account.
    if (input.mode === 'sample') {
      if (!sampleAllowed)
        return NextResponse.json({ error: 'Sample data is off on this server.' }, { status: 403 });
      if (!input.email) throw new Error('Enter your email address.');
      if (!input.password) throw new Error('Enter any password.');
      // A real account's session wins over the demo cookie, so opening the demo signs it out here.
      if (hasSupabase) await (await supabase()).auth.signOut();
      const id = await accountId(input.email);
      await setDemoSession(id);
      return NextResponse.json({ url: '/app', id });
    }
    // Real accounts: email and password through Supabase.
    if (hasSupabase && (input.mode === 'login' || input.mode === 'signup')) {
      await clearDemoSession();
      if (!input.email) throw new Error('Enter your email address.');
      if (!input.password) throw new Error('Enter your password.');
      const db = await supabase();
      // Whoever was signed in on this browser is signed out first. Otherwise their session wins
      // over the new account, and a brand-new email lands in someone else's workspace instead
      // of onboarding.
      await db.auth.signOut();
      if (input.mode === 'signup') {
        if (input.password.length < 8)
          return NextResponse.json(
            { error: 'Use at least 8 characters for your password.' },
            { status: 400 },
          );
        const { data, error } = await db.auth.signUp({
          email: input.email,
          password: input.password,
          options: { emailRedirectTo: siteUrl + '/auth/callback' },
        });
        if (data?.session) return NextResponse.json({ url: '/app' });
        // Supabase answers a sign-up for an existing email with an error, or (when email
        // confirmation is on) with a user that has no identities. Either way: it's an existing
        // account, so send them to log in rather than making a second one.
        const exists =
          (error && /already|registered|exists/i.test(error.message)) ||
          (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);
        if (exists)
          return NextResponse.json(
            {
              error:
                'You already have a Grid account with this email. Log in instead, with your password or the Google or LinkedIn button you used before.',
              exists: true,
            },
            { status: 409 },
          );
        // A new account with no session yet: email confirmation is on. Try signing in, in case the
        // project lets unconfirmed accounts in; a new account always lands in onboarding.
        const retry = await db.auth.signInWithPassword({
          email: input.email,
          password: input.password,
        });
        if (!retry.error) return NextResponse.json({ url: '/app' });
        // Supabase couldn't start a session (confirmation email, rate limit, blocked address).
        // Don't stop a new person at the door: open a fresh, empty workspace for this email,
        // so they go straight into onboarding. Its own id, so it never picks up sample data.
        if (sampleAllowed) {
          const id = await accountId('new:' + input.email);
          await setDemoSession(id);
          return NextResponse.json({ url: '/app', id });
        }
        if (error)
          return NextResponse.json(
            { error: 'We couldn’t create that account. Try a different email.' },
            { status: 400 },
          );
        return NextResponse.json({
          message: 'Check your inbox to confirm your email. Then you’re in.',
        });
      }
      const { error } = await db.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error)
        return NextResponse.json(
          {
            error: /confirm/i.test(error.message)
              ? 'Confirm your email first. Check your inbox for the link.'
              : 'That email and password don’t match. Try again, or email yourself a sign-in link.',
          },
          { status: 400 },
        );
      return NextResponse.json({ url: '/app' });
    }
    if (input.mode === 'demo' || input.mode === 'login' || input.mode === 'signup') {
      await clearDemoSession();
      if (input.mode === 'demo' ? !sampleAllowed : !demoAllowed)
        return NextResponse.json({ error: 'Demo mode is disabled.' }, { status: 403 });
      // Prototype accounts: any email and password work. The account id is derived from the
      // email so the same person gets the same local workspace back when they log in again.
      let id = crypto.randomUUID();
      if (input.mode !== 'demo') {
        if (!input.email) throw new Error('Enter your email address.');
        if (!input.password) throw new Error('Enter your password.');
        id = await accountId(input.email);
      }
      await setDemoSession(id);
      return NextResponse.json({ url: '/app', id });
    }
    if (
      !hasSupabase &&
      demoAllowed &&
      (input.mode === 'google' || input.mode === 'linkedin' || input.mode === 'microsoft')
    ) {
      // Prototype: with no real auth provider connected, Google, LinkedIn and Microsoft start a
      // fresh demo account, the same as signing up with any email. New accounts land in onboarding.
      await clearDemoSession();
      const id = crypto.randomUUID();
      await setDemoSession(id);
      return NextResponse.json({ url: '/app', id });
    }
    if (!hasSupabase) {
      const how =
        { google: 'Google', linkedin: 'LinkedIn', microsoft: 'Microsoft' }[
          input.mode as 'google' | 'linkedin' | 'microsoft'
        ] || 'Email';
      return NextResponse.json(
        {
          error: `${how} sign-in isn’t connected on this server yet. Use the demo to try Grid.`,
        },
        { status: 503 },
      );
    }
    await clearDemoSession();
    const db = await supabase();
    if (input.mode === 'google' || input.mode === 'linkedin' || input.mode === 'microsoft') {
      if (!ssoProviders[input.mode]) throw new Error('This sign-in option is off.');
      const { data, error } = await db.auth.signInWithOAuth({
        // Supabase's provider ids: LinkedIn is "Sign in with LinkedIn" (OpenID Connect).
        provider: { google: 'google', linkedin: 'linkedin_oidc', microsoft: 'azure' }[
          input.mode
        ] as 'google' | 'linkedin_oidc' | 'azure',
        options: {
          redirectTo: siteUrl + '/auth/callback',
          ...(input.mode !== 'google' ? { scopes: 'openid email profile' } : {}),
        },
      });
      if (error) throw error;
      return NextResponse.json({ url: data.url });
    }
    if (input.mode === 'sso') {
      // School or work SSO (SAML): the email's domain picks the identity provider.
      const domain = input.email?.split('@')[1]?.toLowerCase();
      if (!ssoProviders.saml || !domain)
        return NextResponse.json(
          { error: 'Enter your school or work email first.' },
          { status: 400 },
        );
      const { data, error } = await db.auth.signInWithSSO({
        domain,
        options: { redirectTo: siteUrl + '/auth/callback' },
      });
      if (error || !data?.url)
        return NextResponse.json(
          {
            error: `${domain} hasn’t set up single sign-on with Grid yet. Use Microsoft, Google or an email link.`,
          },
          { status: 400 },
        );
      return NextResponse.json({ url: data.url });
    }
    if (!input.email) throw new Error('Enter your email address.');
    const { error } = await db.auth.signInWithOtp({
      email: input.email,
      options: { emailRedirectTo: siteUrl + '/auth/callback' },
    });
    if (error) throw error;
    return NextResponse.json({ message: 'Check your inbox for your sign-in link.' });
  } catch {
    return NextResponse.json(
      { error: 'We could not sign you in. Check your details and try again.' },
      { status: 400 },
    );
  }
}
