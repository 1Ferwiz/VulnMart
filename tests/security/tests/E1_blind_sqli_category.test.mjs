import { request, assert } from '../lib/http.mjs';

export const id = 'E1';
export const title = 'Boolean-blind SQL injection in category filter';

// Real attack: two category payloads that differ only in a TRUE vs FALSE SQL condition.
// On v1 they return different result counts (a boolean oracle). A safe server validates the
// UUID and rejects both identically, so there is no oracle.
async function count(categoryId) {
  const res = await request(`/api/v1/products?categoryId=${encodeURIComponent(categoryId)}`);
  return { status: res.status, n: Array.isArray(res.json?.data) ? res.json.data.length : -1 };
}

export async function run() {
  const t = await count(`x' OR '1'='1`);
  const f = await count(`x' OR '1'='2`);
  const oracle = t.status === 200 && f.status === 200 && t.n !== f.n;
  assert(!oracle,
    `category filter is a boolean SQLi oracle: TRUE->${t.n} rows vs FALSE->${f.n} rows (status ${t.status}/${f.status})`);
}
