import { request, assert } from '../lib/http.mjs';
import { SEED_PRODUCT } from '../lib/config.mjs';
import { createUserSession, createSingleUseCoupon, deleteCoupon } from '../lib/db.mjs';

export const id = 'E42';
export const title = 'Race condition on single-use coupon redemption';

const N = 5; // concurrent shoppers, each buying a DISTINCT product so the per-product row
// lock in checkout does not serialize them; the only contended row is the shared coupon.

export async function run() {
  const code = `RACE_${Date.now().toString(36).toUpperCase()}`;
  await createSingleUseCoupon(code, { maxUses: 1, percent: 10 });
  try {
    const shoppers = [];
    for (let i = 0; i < N; i += 1) {
      const c = await createUserSession({ balance: 1000000 });
      const add = await request(`/api/v1/cart/items/${SEED_PRODUCT(i + 1)}`, {
        method: 'PUT', cookie: c.cookie, body: { quantity: 1 } });
      assert(add.status === 200 || add.status === 201, `cart add for shopper ${i} -> ${add.status}`);
      shoppers.push(c);
    }
    const results = await Promise.all(
      shoppers.map((c) => request('/api/v1/checkout', { method: 'POST', cookie: c.cookie, body: { couponCode: code } })),
    );
    const successes = results.filter((r) => r.status === 201).length;
    assert(successes <= 1, `single-use coupon redeemed by ${successes} concurrent checkouts (race condition)`);
  } finally {
    await deleteCoupon(code).catch(() => {});
  }
}
