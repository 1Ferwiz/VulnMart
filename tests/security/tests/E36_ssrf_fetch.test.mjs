import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'E36';
export const title = 'SSRF in remote file fetch';

// Real attack: ask the server to fetch an internal-only URL. With an empty allowlist a safe
// server refuses; on v1 it fetches internal services and stores the response.
export async function run() {
  const { cookie } = await createUserSession();
  const res = await request('/api/v1/files/fetch', {
    method: 'POST',
    cookie,
    body: { url: 'http://api:3000/api/', isPublic: false },
  });
  assert(res.status !== 201,
    `server fetched an internal URL -> ${res.status} (SSRF; expected 400/403)`);
}
