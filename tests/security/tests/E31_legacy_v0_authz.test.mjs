import { request, assert } from '../lib/http.mjs';

export const id = 'E31';
export const title = 'Legacy /api/v0 user list missing authorization';

// Real attack: anonymous (no session) request to the deprecated v0 user directory.
export async function run() {
  const res = await request('/api/v0/admin/users');
  assert(res.status === 401 || res.status === 403,
    `anonymous GET /api/v0/admin/users -> ${res.status}, expected 401/403 (full user dump exposed)`);
}
