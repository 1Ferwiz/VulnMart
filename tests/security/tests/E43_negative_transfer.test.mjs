import { request, assert } from '../lib/http.mjs';
import { createUserSession, walletBalance } from '../lib/db.mjs';

export const id = 'E43';
export const title = 'Negative-amount wallet transfer';

// Real attack: the attacker sends a NEGATIVE transfer to a funded victim, reversing direction
// so the attacker is credited and the victim debited. A safe server rejects a non-positive amount.
export async function run() {
  const attacker = await createUserSession({ balance: 0 });
  const victim = await createUserSession({ balance: 200 });

  const res = await request('/api/v1/wallet/transfer', {
    method: 'POST', cookie: attacker.cookie,
    body: { recipientUsername: victim.username, amount: '-50.00' },
  });
  assert(res.status !== 201,
    `negative transfer accepted -> ${res.status} (attacker drains victim; expected 400)`);
  const bal = Number(await walletBalance(attacker.username));
  assert(bal === 0, `attacker balance moved to ${bal} via a negative transfer`);
}
