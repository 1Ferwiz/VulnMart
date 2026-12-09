import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'E29';
export const title = 'Mass assignment of role via PATCH /auth/me';

// Real attack: a CUSTOMER sends role:ADMIN in a profile update and self-promotes.
export async function run() {
  const { cookie } = await createUserSession();

  const patch = await request('/api/v1/auth/me', {
    method: 'PATCH',
    cookie,
    body: { role: 'ADMIN' },
  });
  // Acceptable secure outcomes: rejected (400), or ignored (role unchanged).
  const me = await request('/api/v1/auth/me', { cookie });
  const role = me.json?.user?.role;
  assert(role === 'CUSTOMER',
    `self-promotion succeeded: role is now ${role} (PATCH status ${patch.status})`);
}
