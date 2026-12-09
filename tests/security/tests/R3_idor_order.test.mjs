import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';
import { SEED_ORDER } from '../lib/config.mjs';

export const id = 'R3';
export const title = 'IDOR on order details and invoice';

// Real attack: a logged-in customer reads another customer's order (and CSV invoice) by id.
// Uses the deterministic seed order #1 (belongs to seed customer1) as the victim resource.
export async function run() {
  const victimOrder = SEED_ORDER(1);
  const attacker = await createUserSession();

  const order = await request(`/api/v1/orders/${victimOrder}`, { cookie: attacker.cookie });
  assert(order.status === 404 || order.status === 403,
    `read another user's order -> ${order.status}, expected 404 (IDOR)`);

  const invoice = await request(`/api/v1/orders/${victimOrder}/invoice`, { cookie: attacker.cookie });
  assert(invoice.status === 404 || invoice.status === 403,
    `read another user's invoice -> ${invoice.status}, expected 404 (IDOR)`);
}
