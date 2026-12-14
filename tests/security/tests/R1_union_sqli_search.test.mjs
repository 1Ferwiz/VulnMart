import { request, assert } from '../lib/http.mjs';

export const id = 'R1';
export const title = 'UNION SQL injection in product search';

// Real attack: a 13-column UNION payload in the public product search reads the User table
// (emails + password hashes) into the product list. A safe server binds the term as a
// parameter, so the payload is treated literally and nothing is disclosed.
export async function run() {
  const payload =
    `zzz%') UNION SELECT id, email, "passwordHash", '0', 0, true, NULL, ` +
    `"createdAt", "updatedAt", NULL, NULL, id, username FROM "User"-- `;
  const res = await request(`/api/v1/products?search=${encodeURIComponent(payload)}`);
  const body = res.text || '';
  assert(!/\$argon2/i.test(body), 'search leaked password hashes (UNION SQLi works)');
  assert(!/@vulnmart\.test/i.test(body), 'search leaked user emails (UNION SQLi works)');
}
