# Module D — Implementation Summary (Transactions / Commerce)

Status: **implemented** on branch `feat/frontend-and-back-vuln-transactions`. Covers the
React commerce UI (cart, checkout, orders, wallet, invoice) and the three Module-D lab
vulnerabilities. Internal lab notes — not the controlled `VULNS.md` manifest; do not
publish outside the course.

- Related contracts: [Module D API](module-d-api.md) · [Threat controls](module-d-threat-controls.md)
- Phase-0 scenarios owned by Module D: **R3 → T05**, **E42 → T03**, **E43 → T03**

---

## 1. What happened in this module

**Backend** — the transactions API (cart, checkout, orders, invoices, wallet, admin
fulfillment) was delivered securely. For the lab we re-introduced the three assigned
scenarios, each with a `// [VULN:…]` tag and a Phase-3 remediation note. Backend unit suite
passes (62 tests); `nest build` clean.

**Frontend** — built the full shopper flow:
- Cart with quantity controls, remove, live subtotal, coupon field, and checkout.
- Orders list + order detail with **CSV invoice download**.
- Wallet: balance, paginated ledger, and a send-money (transfer) form.
- "Add to cart" wired on the product detail page.

Typed client in [lib/commerce.ts](../app/web/src/lib/commerce.ts); pages under
[features/commerce/](../app/web/src/features/commerce/). `npm run build` and `oxlint` pass.

---

## 2. Pages / screens you can visit

Customer links (Orders, Wallet, Cart) appear in the top bar for CUSTOMER accounts.

| Route | Auth | What it does |
|---|---|---|
| `/cart` | CUSTOMER | Cart contents, quantity/remove, coupon code, checkout (pays from wallet). |
| `/orders` | CUSTOMER | Paginated order history with status badges. |
| `/orders/:id` | signed-in | Order detail + totals + **Download invoice (CSV)**. |
| `/wallet` | signed-in | Balance, transaction ledger, and user-to-user transfer form. |

Seed accounts: `customer1`–`customer5` (`VulnMartDemo123!`). Wallets start at 0; fund them
with the development demo-funding CLI (see [module-d-api.md](module-d-api.md#development-demo-funding))
or add balance directly in the lab DB.

---

## 3. Dummy / placeholder data

None specific to Module D — cart/orders/wallet all use live API data. Product thumbnails
still fall back to a letter tile (image pipeline is Module E), and the storefront is the
real catalog from Module C.

---

## 4. Where the vulnerabilities are (Module D: 3 of the 20 selected)

| ID | Scenario → threat | Location | Reachable via |
|---|---|---|---|
| **R3** | IDOR in order details / invoice lookup → T05 | [orders.service.ts:77](../app/api/src/modules/transactions/orders.service.ts#L77) | `GET /api/v1/orders/:id` and `/orders/:id/invoice` with any authenticated session. |
| **E42** | Race condition in single-use coupon redemption → T03 | [checkout.service.ts:123](../app/api/src/modules/transactions/checkout.service.ts#L123) | Concurrent `POST /api/v1/checkout` with the same coupon. |
| **E43** | Negative-amount tampering in wallet transfer → T03 | DTO [transaction.dto.ts:25](../app/api/src/modules/transactions/dto/transaction.dto.ts#L25); service [wallet.service.ts:74](../app/api/src/modules/transactions/wallet.service.ts#L74) & ledger [:128](../app/api/src/modules/transactions/wallet.service.ts#L128) | `POST /api/v1/wallet/transfer` with a negative `amount`. |

### How each works — verified live on the Docker stack

- **R3 (IDOR).** `OrdersService.get()` no longer scopes the lookup by `userId`, so any
  authenticated user reads another customer's order *and* its CSV invoice by id. Verified:
  `customer3` read `customer1`'s order (`80000000-…-001`, total 2197.00) and its invoice.
  The order **list** stays correctly owner-scoped — only `/orders/:id` leaks. Phase 3
  restores `where: { id, userId }`.
- **E43 (negative transfer).** The amount DTO accepts a leading `-` and the service skips
  the positive check, so a negative transfer flips direction. The `WalletTransaction.amount
  > 0` CHECK is sidestepped by recording `value.abs()` in the ledger while the balances
  move by the signed value. Verified: `customer1` sent `-50.00` to `customer2` →
  **customer1 0.00 → 50.00, customer2 100.00 → 50.00** (funds stolen from the victim).
  Works against any funded victim; against an under-funded one the `Wallet.balance >= 0`
  CHECK rolls it back. Phase 3 restores `positiveMoney` + the non-negative format and
  `amount: value`.
- **E42 (coupon race).** `lockCoupon` reads the coupon **without** `FOR UPDATE`, so under
  the ReadCommitted checkout transaction concurrent requests all pass the
  `usedCount < maxUses` check. It is reproducible when the competing checkouts buy
  **different products** (same-product carts serialize on the product row lock instead).
  Verified: 5 concurrent checkouts with a `maxUses = 1` coupon and distinct products →
  **4 succeeded, usedCount = 4, 4 redemptions**. Phase 3 restores `… WHERE code = ${code}
  FOR UPDATE`.

### Tests touched
Module D e2e (`app/api/test/module-d.e2e-spec.ts`): R3 non-owner order/invoice now assert
`200` (was `404`); the transfer 400-list drops `-1.50` and `0.00` (now accepted by the DTO).
The coupon-race e2e uses the **same product**, so it still serializes to `[201, 409]` and is
unchanged. E2e runs live against the Docker stack; note the global login throttle (20/60s)
can make running every suite back-to-back flaky on the `login` setup — space the suites or
run them individually.

---

## 5. Next steps

1. Wire wallet funding into the UI (currently CLI/DB only), and surface coupon validity and
   stock errors more richly at checkout.
2. Add admin order-fulfillment UI (`PATCH /admin/orders/:id/status`) to the admin console.
3. Add R3/E42/E43 to the controlled `VULNS.md` manifest and security tests under
   `tests/security/` (the E42 test should fire several concurrent, different-product
   checkouts to trigger the race deterministically).
4. Phase 3 remediation: restore owner scoping (R3), `FOR UPDATE` on the coupon (E42), and
   `positiveMoney` + non-negative DTO + `amount: value` (E43).

---

## 6. Quick verification

```powershell
cd app/api; npx jest --runInBand        # 62 unit tests
npx nest build                          # clean
cd ../web; npm run build ; npm run lint
# Full stack: docker compose up -d --build  →  http://127.0.0.1:3000/
```
