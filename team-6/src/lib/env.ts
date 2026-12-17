/** The public contact address: support, replies to demo emails, "Talk to our team". */
export const siteEmail = process.env.SUPPORT_EMAIL || 'grid.ai.toronto@gmail.com';
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3100';
export const hasSupabase = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
/** The sample workspace (any email, any password). Works alongside real Supabase accounts. */
export const sampleAllowed =
  process.env.NODE_ENV !== 'production' || process.env.ALLOW_PRODUCTION_DEMO === 'true';
/** Password-less prototype accounts, only when there is no real auth at all. */
export const demoAllowed = !hasSupabase && sampleAllowed;
export const billingEnabled = process.env.STRIPE_ENABLED === 'true';

/*
 * Single sign-on. Google and Microsoft (Entra ID, used by most universities including U of T) are
 * OAuth providers switched on in Supabase → Authentication → Providers. School or work SSO is SAML
 * through Supabase (Pro plan); turn it on with AUTH_SAML=true once a school's identity provider is
 * added (supabase sso add …).
 */
/*
 * Sign-in buttons. Google and LinkedIn are on by default and show even without Supabase, so the
 * login looks like the real product; without Supabase a click explains it isn't connected yet.
 * Microsoft (Azure) and school or work SSO (SAML) are opt-in.
 */
export const ssoProviders = {
  google: process.env.AUTH_GOOGLE !== 'false',
  linkedin: process.env.AUTH_LINKEDIN !== 'false',
  microsoft: process.env.AUTH_MICROSOFT === 'true',
  saml: hasSupabase && process.env.AUTH_SAML === 'true',
};
export type SsoProviders = typeof ssoProviders;
