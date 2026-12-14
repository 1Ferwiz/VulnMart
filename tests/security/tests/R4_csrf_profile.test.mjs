import { request, assert, uniqueName } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'R4';
export const title = 'CSRF on profile update (missing origin check)';

// Real attack: a state-changing PATCH /auth/me carrying a foreign Origin (as a forged
// cross-site request would) is accepted on the victim's session. A safe server rejects it.
export async function run() {
  const { cookie } = await createUserSession();
  const newName = uniqueName('csrf');
  const res = await request('/api/v1/auth/me', {
    method: 'PATCH',
    cookie,
    origin: 'http://evil.attacker.test',
    body: { username: newName },
  });
  assert(res.status === 403,
    `cross-origin PATCH /auth/me -> ${res.status}, expected 403 (CSRF origin guard missing)`);
}
