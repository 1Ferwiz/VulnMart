import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'R8';
export const title = 'Sensitive data exposure in GET /auth/me';

// Real attack: read your own session profile and look for server-only fields.
export async function run() {
  const { cookie } = await createUserSession();
  const me = await request('/api/v1/auth/me', { cookie });
  assert(me.status === 200, `GET /me returned ${me.status}`);
  const user = me.json?.user ?? {};
  const leaked = ['passwordHash', 'createdAt', 'updatedAt'].filter((k) => k in user);
  assert(leaked.length === 0, `GET /me leaks sensitive fields: ${leaked.join(', ')}`);
}
