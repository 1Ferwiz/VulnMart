import { request, assert } from '../lib/http.mjs';
import { SEED_PASSWORD } from '../lib/config.mjs';

export const id = 'E11';
export const title = 'Open redirect via post-login returnTo';

// Real attack: supply an absolute off-site returnTo at login; on v1 it is echoed back verbatim
// for the client to follow. Uses a seed account (login is not the vulnerability here).
export async function run() {
  const evil = 'https://evil.example/phish';
  const li = await request('/api/v1/auth/login', {
    method: 'POST', body: { identifier: 'customer5', password: SEED_PASSWORD, returnTo: evil },
  });
  assert(li.status === 200, `login returned ${li.status}`);
  const returned = li.json?.returnTo;
  const unsafe = typeof returned === 'string' && /^(https?:)?\/\//i.test(returned);
  assert(!unsafe, `returnTo echoed an off-site absolute URL: ${returned}`);
}
