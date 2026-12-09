import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'R7';
export const title = 'Broken function-level authorization on admin user list';

// Real attack: a plain CUSTOMER calls the admin-only user directory endpoints.
export async function run() {
  const { cookie } = await createUserSession();
  const list = await request('/api/v1/admin/users', { cookie });
  assert(list.status === 403 || list.status === 401,
    `customer read GET /admin/users -> ${list.status}, expected 403`);
}
