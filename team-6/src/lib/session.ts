import { cookies } from 'next/headers';
// The demo session cookie must survive inside a cross-site iframe (e.g. a Framer or deck embed).
// Browsers only store third-party cookies that are SameSite=None + Secure, and Partitioned (CHIPS)
// keys the cookie to the embedding site so it is not a tracking cookie. Local http dev stays Lax.
const production = process.env.NODE_ENV === 'production';
const options = {
  httpOnly: true,
  path: '/',
  sameSite: production ? ('none' as const) : ('lax' as const),
  secure: production,
  partitioned: production,
};
export async function setDemoSession(id: string) {
  (await cookies()).set('grid-demo', id, { ...options, maxAge: 60 * 60 * 24 * 14 });
}
// A partitioned cookie is only cleared by an expired cookie with the same attributes.
export async function clearDemoSession() {
  (await cookies()).set('grid-demo', '', { ...options, maxAge: 0 });
}
