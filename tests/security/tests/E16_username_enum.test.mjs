import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'E16';
export const title = 'Username/email enumeration on login';

// Real attack: compare the login response for a KNOWN account (wrong password) against an
// UNKNOWN account. On v1 the message/status differ, revealing which accounts exist.
export async function run() {
  const { username } = await createUserSession();

  const known = await request('/api/v1/auth/login', {
    method: 'POST', body: { identifier: username, password: 'WrongPassword000!' },
  });
  const unknown = await request('/api/v1/auth/login', {
    method: 'POST', body: { identifier: 'nope_' + username, password: 'WrongPassword000!' },
  });

  assert(known.status === 401 && unknown.status === 401,
    `expected both 401, got ${known.status} / ${unknown.status}`);
  assert(JSON.stringify(known.json?.message) === JSON.stringify(unknown.json?.message),
    `distinct error messages leak account existence: known="${known.json?.message}" vs unknown="${unknown.json?.message}"`);
}
