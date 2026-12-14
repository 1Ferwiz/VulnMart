import { request, login, registerCustomer, assert, SESSION_COOKIE } from '../lib/http.mjs';

export const id = 'R6';
export const title = 'Session fixation: cookie hardening + logout revocation';

// Real attack: capture a session cookie, "log out", then replay the captured cookie.
// On v1 the server never revokes the session, and the cookie is not HttpOnly.
export async function run() {
  const { username } = await registerCustomer();
  const li = await login(username, 'SecurityTestPw123!');
  assert(li.cookie, 'login did not set a session cookie');

  // Hardening: the session cookie must be HttpOnly (not readable from document.cookie / XSS).
  const raw = li.setCookie.find((c) => /vm_session=/.test(c)) || '';
  assert(/httponly/i.test(raw), 'session cookie is not HttpOnly (readable by script)');

  // Revocation: after logout the captured cookie must no longer authenticate.
  const out = await request('/api/v1/auth/logout', { method: 'POST', cookie: li.cookie });
  assert(out.status === 204, `logout returned ${out.status}`);

  const replay = await request('/api/v1/auth/me', { cookie: li.cookie });
  assert(replay.status === 401, `replayed session after logout returned ${replay.status}, expected 401 (session not revoked)`);
}
