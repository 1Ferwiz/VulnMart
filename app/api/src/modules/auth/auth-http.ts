import type { CookieOptions } from 'express';

const localOrigins = ['http://localhost:3000', 'http://127.0.0.1:3000'];
const configuredOrigin = process.env.PUBLIC_APP_ORIGIN || undefined;
const publicUrl = new URL(configuredOrigin ?? localOrigins[0]);

if (
  (publicUrl.protocol !== 'https:' &&
    !(
      publicUrl.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(publicUrl.hostname)
    )) ||
  publicUrl.username ||
  publicUrl.password ||
  publicUrl.pathname !== '/' ||
  publicUrl.search ||
  publicUrl.hash
) {
  throw new Error(
    'PUBLIC_APP_ORIGIN must be an HTTPS origin or loopback HTTP origin',
  );
}

export const publicOrigin = publicUrl.origin;
export const allowedOrigins = new Set(
  configuredOrigin ? [publicOrigin] : localOrigins,
);

export const sessionCookie = 'vm_session';
// [VULN:R6] (T04) Session cookie hardening flags removed for the lab. HttpOnly is off
// so the opaque session ID is readable from document.cookie (reachable via stored XSS,
// R2), and Secure is forced off. Phase 3 restores { httpOnly: true, secure on HTTPS,
// sameSite: 'lax' }. SameSite stays 'lax' so the dev login flow keeps working; the
// CSRF chain (R4) relies on the removed server-side origin check, and the HTTPS lab
// profile can set sameSite 'none' for full cross-site exploitation.
export const sessionCookieOptions: CookieOptions = {
  path: '/',
  httpOnly: true,
  secure: publicOrigin.startsWith('https:'), // true on the HTTPS lab profile, false on the HTTP lab profile
  sameSite: 'lax',
};

export function safeReturnPath(value: string): string {
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return '/';
  }

  const url = URL.parse(value, publicOrigin);
  if (!url || url.origin !== publicOrigin || url.pathname.startsWith('//'))
    return '/';
  return url.pathname + url.search + url.hash;
}
