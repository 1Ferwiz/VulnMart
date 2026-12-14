// Fixture helpers. These only CREATE / FUND / CLEAN UP test data (wallets, coupons) that
// the app exposes no API for. They are never used to make a pass/fail decision — every
// assertion in a test comes from the real HTTP attack. pg is pure JavaScript (no native build).
import pg from 'pg';
import { DATABASE_URL } from './config.mjs';

let pool;
export function db() {
  if (!pool) pool = new pg.Pool({ connectionString: DATABASE_URL, max: 4 });
  return pool;
}

export async function fundWallet(username, amount) {
  await db().query(
    `UPDATE "Wallet" SET balance = $1 WHERE "userId" = (SELECT id FROM "User" WHERE username = $2)`,
    [String(amount), username],
  );
}

export async function walletBalance(username) {
  const r = await db().query(
    `SELECT balance FROM "Wallet" WHERE "userId" = (SELECT id FROM "User" WHERE username = $1)`,
    [username],
  );
  return r.rows[0]?.balance;
}

// Create (or reset) a single-use percentage coupon. Returns the code.
export async function createSingleUseCoupon(code, { maxUses = 1, percent = 10 } = {}) {
  await db().query(
    `INSERT INTO "Coupon" (id, code, "discountType", "discountValue", "maxUses", "usedCount", "isActive", "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'PERCENTAGE', $2, $3, 0, true, now(), now())
     ON CONFLICT (code) DO UPDATE SET "usedCount" = 0, "maxUses" = $3, "isActive" = true, "discountValue" = $2`,
    [code, String(percent), maxUses],
  );
  return code;
}

export async function couponUsedCount(code) {
  const r = await db().query(`SELECT "usedCount" FROM "Coupon" WHERE code = $1`, [code]);
  return r.rows[0]?.usedCount;
}

export async function deleteCoupon(code) {
  const r = await db().query(`SELECT id FROM "Coupon" WHERE code = $1`, [code]);
  const id = r.rows[0]?.id;
  if (!id) return;
  await db().query(`DELETE FROM "CouponRedemption" WHERE "couponId" = $1`, [id]);
  await db().query(`DELETE FROM "Coupon" WHERE id = $1`, [id]);
}

export async function closeDb() {
  if (pool) await pool.end();
  pool = undefined;
}

import { randomBytes, createHash } from 'node:crypto';
import { uniqueName } from './http.mjs';

// Create a ready-to-use account with an active session WITHOUT touching the rate-limited
// /auth/register and /auth/login endpoints. Returns { id, username, email, cookie }.
// This is test-data setup only (the app has no unthrottled account API); every assertion
// still comes from the real HTTP attack. passwordHash is copied from a seed account so the
// row is valid; the session token is injected directly, matching how the app stores it
// (sha256 of an opaque token).
export async function createUserSession({ role = 'CUSTOMER', balance = 0 } = {}) {
  const username = uniqueName('sec');
  const email = `${username}@sectest.local`;
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO "User" (id, email, username, "passwordHash", role, "isBanned", "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2,
               (SELECT "passwordHash" FROM "User" WHERE username = 'admin'), $3::"Role", false, now(), now())
       RETURNING id`,
      [email, username, role],
    );
    const id = rows[0].id;
    await client.query(
      `INSERT INTO "Wallet" (id, "userId", balance, "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, now(), now())`,
      [id, String(balance)],
    );
    await client.query(
      `INSERT INTO "Cart" (id, "userId", "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, now(), now())`,
      [id],
    );
    await client.query(
      `INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt", "createdAt")
       VALUES (gen_random_uuid(), $1, $2, now() + interval '1 day', now())`,
      [tokenHash, id],
    );
    await client.query('COMMIT');
    return { id, username, email, cookie: `vm_session=${token}` };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
