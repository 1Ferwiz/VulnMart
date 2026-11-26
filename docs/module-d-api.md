# Module D transactions API

Module D implements carts, checkout with the internal wallet, coupons, order history and fulfillment, wallet transfers, and CSV invoices. The backend is complete and independently verified at `dd2697d` on `feature/backend-transactions`. The frontend and assigned educational scenarios are pending teammate work. Response examples use illustrative IDs and values.

## Routes and access

Use relative URLs on the Docker-served origin and let the browser manage the `vm_session` cookie with `credentials: 'same-origin'`. Send JSON objects for writes with a body. Non-browser clients must set the accepted `Origin` on POST, PUT, PATCH, and DELETE. The defaults are `http://127.0.0.1:3000` and `http://localhost:3000`. Setting `PUBLIC_APP_ORIGIN` replaces both defaults. See the [account login contract](module-a-api.md#registration-and-sessions).

| Method | Path | Access | Success |
|---|---|---|---|
| GET | `/api/v1/cart` | Active customer | 200 with cart |
| PUT | `/api/v1/cart/items/:productId` | Active customer | 200 with updated cart |
| DELETE | `/api/v1/cart/items/:productId` | Active customer | 204, empty |
| POST | `/api/v1/checkout` | Active customer | 201 with order detail |
| GET | `/api/v1/orders` | Active customer | 200 with paginated own order summaries |
| GET | `/api/v1/orders/:id` | Active order owner | 200 with order detail |
| PATCH | `/api/v1/admin/orders/:id/status` | Active admin | 200 with order summary |
| GET | `/api/v1/orders/:id/invoice` | Active order owner | 200 with CSV attachment |
| GET | `/api/v1/wallet` | Any active user | 200 with own balance and paginated ledger |
| POST | `/api/v1/wallet/transfer` | Any active user | 201 with transfer receipt |

IDs in routes are UUIDs. Sessions determine cart, order, and wallet ownership. Order owners can still retrieve their order and invoice if their role changes. Order listing and checkout require the customer role. POST, PUT, and PATCH reject unexpected body fields. All monetary fields use EGP with exactly two decimal digits in JSON strings. Timestamps are ISO 8601 UTC strings.

| Status | Meaning |
|---|---|
| 400 | Invalid UUID, malformed JSON, missing or unexpected body field, invalid query parameter, or invalid transfer amount |
| 401 | Missing or invalid session, or acting account is unavailable |
| 403 | Wrong role or disallowed request origin |
| 404 | Missing cart, product, wallet, recipient, or order, or the order belongs to another user |
| 409 | Empty cart, unavailable product or coupon, insufficient stock or funds, amount exceeding storage limits, self-transfer, invalid order transition, or a transaction conflict after retry |
| 500 | Unexpected server error. Database failures during a write roll back its changes. |
| 503 | Marketplace maintenance is active |

Error bodies include `statusCode`, `message`, and usually `error`. Maintenance applies to all the listed routes except the admin status update. The session, role where required, and trusted origin are checked before maintenance. Account recovery, public settings, and existing admin endpoints remain available. Module E still needs to apply maintenance to its designated file operations.

## Cart

GET and PUT return the same cart shape. Unit prices and stock come from the current product rows. A cart item is available when its product meets [Module C visibility rules](module-c-api.md#products) and stock can cover its current quantity. Items from deactivated or unavailable products stay visible in the cart with `available: false`. The subtotal includes every displayed item and is a quote.

```json
{
  "id":"2c064fee-7cf2-4e0f-b48f-29dd2a24a193",
  "items":[{
    "productId":"70000000-0000-4000-8000-000000000001",
    "name":"Wireless Mouse",
    "imageUrl":null,
    "unitPrice":"349.00",
    "quantity":2,
    "stock":30,
    "available":true,
    "lineSubtotal":"698.00"
  }],
  "subtotal":"698.00"
}
```

An empty cart has `items: []` and `subtotal: "0.00"`. For PUT, send `{"quantity":2}`. The value is a JSON integer from 1 through 2147483647 and sets the **absolute** quantity. A missing product returns 404. An unavailable product or insufficient stock returns 409. Cart updates neither reserve nor decrement stock.

DELETE is idempotent for a valid product UUID, including an unavailable product or an absent cart item. It returns an empty 204 if the caller's cart exists.

## Checkout

Send `{}` for no coupon or `{"couponCode":"WELCOME10"}` to apply one. A supplied code must be a string. It is trimmed and uppercased, then validated as 1–64 ASCII letters, digits, underscores, or hyphens. The server derives stock, prices, totals, payment state, wallet, and order owner from current data.

Checkout locks and revalidates the customer, cart, relevant seller and stock rows, any coupon, and the buyer's wallet. It commits the paid order and snapshots, stock deductions, wallet debit, coupon usage and redemption, and cart clearing together. A second concurrent checkout of the same cart must wait, then encounters an empty cart if the first succeeds. The full undiscounted subtotal must fit `Decimal(12,2)` (maximum `9999999999.99`).

A coupon must exist, be active, be unexpired, and have remaining global uses. Percentage discounts are rounded half-up to cents. Fixed discounts use the stored amount. The discount is capped at the subtotal. Successful checkouts consume one use and create a redemption. Customers may reuse a coupon while global usage allows it. A zero total creates a paid order without a debit entry. A nonzero payment generates a `DEBIT` ledger entry with the order UUID as `referenceId`. Checkout uses the internal wallet. Seller settlement, refunds, and external payments are outside this module.

## Orders and fulfillment

`GET /api/v1/orders` and wallet history accept decimal integers for `page` (1–9007199254740991, default 1) and `limit` (1–100, default 20). Lists are newest first by `createdAt`, with `id` descending as a tie-breaker. The response envelope is `{ data, pagination: { page, limit, total, totalPages } }`. Empty or out-of-range pages have empty `data`.

Checkout and order detail return this object. The order list and admin status update return summaries with the same top-level fields except `items` and `coupon`.

```json
{
  "id":"63d8bbfa-9eba-4e11-b64d-ddd19c7c17f6",
  "status":"PAID",
  "subtotal":"349.00",
  "discountTotal":"100.00",
  "total":"249.00",
  "currency":"EGP",
  "createdAt":"2026-11-26T12:30:00.000Z",
  "updatedAt":"2026-11-26T12:30:00.000Z",
  "paidAt":"2026-11-26T12:30:00.000Z",
  "items":[{
    "id":"f4b73861-1393-4d59-991a-66faec9bc394",
    "productId":"70000000-0000-4000-8000-000000000001",
    "productName":"Wireless Mouse",
    "quantity":1,
    "unitPrice":"349.00",
    "lineTotal":"349.00"
  }],
  "coupon":{"code":"SAVE100"}
}
```

Names, prices, quantities, and line totals come from the order snapshots. Orders without a redemption return `coupon: null`. Orders without a recorded payment date return `paidAt: null`. Missing or unowned orders return 404 for both detail and invoice.

An administrator sends `{"status":"PROCESSING"}` to the status endpoint with a known order UUID. The paid lifecycle is `PAID → PROCESSING → SHIPPED → DELIVERED`. Each effective update advances one step and requires a recorded payment date. An identical status is a successful no-op. Other transitions return 409. Unknown status values return 400. Existing `PENDING` and `CANCELLED` orders remain readable to their owners. Order detail and invoice access remain owner-only. There is no admin order-list route.

Effective changes record `ADMIN_ORDER_STATUS_CHANGED` on entity `ORDER` with `previousStatus` and `newStatus` in the same transaction as the update. See the [shared audit API](module-b-api.md#audit-history).

## Wallet and transfers

GET returns the caller's wallet and ledger. A missing wallet returns 404. Ledger amounts are positive strings and direction comes from `type`, one of `CREDIT`, `DEBIT`, `TRANSFER_IN`, and `TRANSFER_OUT`. `description` and `referenceId` can be null. The nested ledger uses the paging convention above.

```json
{
  "id":"57a78b23-4797-43a4-8440-421c7d1a96db",
  "balance":"77.54",
  "currency":"EGP",
  "transactions":{
    "data":[{
      "id":"affa116d-c928-421f-821e-ff39d811445e",
      "type":"DEBIT",
      "amount":"22.46",
      "description":"Order payment",
      "referenceId":"63d8bbfa-9eba-4e11-b64d-ddd19c7c17f6",
      "createdAt":"2026-11-26T12:30:00.000Z"
    }],
    "pagination":{"page":1,"limit":20,"total":1,"totalPages":1}
  }
}
```

To transfer, send `{"recipientUsername":"customer2","amount":"15.00"}`. The username is case-sensitive, from 3–30 ASCII letters, digits, or underscores. The amount must be a positive JSON string with at most ten integer digits and two fractional digits, without a sign, exponent, or padded leading zeroes. A recipient must be active and have a wallet. A missing, inactive, or wallet-less recipient returns 404. Self-transfers, insufficient sender funds, or overflowing the recipient balance return 409.

A successful transfer commits both balances and two ledger entries sharing one reference ID. The receipt contains only the updated sender balance.

```json
{"referenceId":"03f7a1ba-3a45-47bc-adec-373e63f0c330","amount":"15.00","currency":"EGP","balance":"62.54"}
```

There are no deposit or withdrawal endpoints. Fresh seed wallets start at zero. Integration tests fund only isolated synthetic accounts.

### Development demo funding

Use `db/fund-demo-wallets.cjs` only on an authorized synthetic development database. From the repository root on the host, with the local Compose database running and the Prisma client generated in `app/api`, run:

```powershell
$env:VULNMART_DEMO_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:5433/vulnmart'
$env:VULNMART_FUND_DEMO_WALLETS = '1'
node db/fund-demo-wallets.cjs
```

The CLI requires explicit opt-in, the VulnMart development database and credentials, and an explicit port at `127.0.0.1`. It refuses production mode and URL query overrides. It matches only active `CUSTOMER` fixtures `customer1` and `customer2` by exact username and `@vulnmart.test` email. It locks each wallet before checking for zero balance and an empty ledger, then commits an EGP `1000.00` increment and one matching `CREDIT` entry with a reference UUID. A nonzero balance or any ledger history causes a skip, including wallets that have spent their grant back to zero. Run the CLI manually, separately from startup and routine seeding.

Verification on two fresh isolated Compose databases passed. The first run credited only the two eligible wallets. A second run and a standard reseed preserved both balances and credit records exactly. A separate run preserved an existing EGP `37.25` balance and the credit and debit history of a zero-balance wallet. An injected ledger-insert failure rolled back the wallet increment. The opt-in, production-mode, and database URL checks also passed.

## CSV invoice

The owner endpoint responds with `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="invoice-<order-id>.csv"`. The export is generated from stored order data in memory and contains no customer contact details. There is one row per item with the order's date, current status, and totals repeated. An order with zero items gets a row with blank item fields.

Columns are `order_id,order_date,order_status,product_name,quantity,unit_price,line_total,subtotal,discount,total,currency`. Fields are quoted, embedded quotes are doubled, and spreadsheet formula-like text is prefixed with an apostrophe. Example:

```csv
"order_id","order_date","order_status","product_name","quantity","unit_price","line_total","subtotal","discount","total","currency"
"63d8bbfa-9eba-4e11-b64d-ddd19c7c17f6","2026-11-26T12:30:00.000Z","PAID","Wireless Mouse","1","349.00","349.00","349.00","100.00","249.00","EGP"
```

## Verification

### Independent local run at `dd2697d`

The run used `feature/backend-transactions` at `dd2697d`, based on `main` at `1ff2381`. The feature branch matched its remote. The implementation diff had no whitespace errors, and the checkout had no unexpected tracked changes.

| Check | Independent result |
|---|---|
| NestJS build | Passed |
| Unit tests | 62/62 across eight suites in 2.824 seconds |
| End-to-end tests | 23/23 across four suites in 8.172 seconds. Module D 8/8, Module C 8/8, Module B 6/6, diagnostic 1/1. |
| Automated total | 85/85 passed, zero failures or skips |
| Isolated Docker startup | All three projects started, with healthy PostgreSQL instances. Each migration and seed container exited 0, and each diagnostic returned nine users. |

### Independent follow-up verification

| Check | Independent result |
|---|---|
| Seed integrity and preservation | Fixture integrity passed. All four preservation checks passed and restored the original values. |
| Isolated Compose cleanup | All three verification environments were stopped and their database volumes retained. |
| Normal Compose startup | Startup succeeded with healthy PostgreSQL and Mailpit services. The migration and seed container exited 0. The existing database retained 13 users. |
| Local API smoke check | Public settings returned the expected VulnMart branding, EGP, enabled registration, and disabled maintenance. The public listing returned the expected product data and reported 20 total products. |

### Implementation-time results

| Check | Result |
|---|---|
| NestJS build and scoped ESLint | Passed |
| Unit tests | 8 suites, 62 tests passed in 2.772 seconds |
| Combined end-to-end tests | 4 suites, 23 tests passed in 8.434 seconds |
| Automated total | 85 passed, zero failed or skipped |
| Isolated Compose startup | All three projects started and ran their tests against separate PostgreSQL volumes. |
| Normal Compose startup | PostgreSQL and Mailpit healthy, migration and seed service exited 0, diagnostic returned 13 users on the existing volume. Catalog and public settings returned 200, and anonymous cart, order list, and wallet requests returned 401. |
| Database counts | 18 application tables, five applied migrations, and 14 custom checks |

The implementation-time end-to-end run included eight Module D tests, six Module B and eight Module C regressions, and one database diagnostic. The existing 74 tests all passed. The three added unit tests cover Decimal rounding, precision, and CSV output.

### Persistence evidence

During Module D implementation, a checkout with `SAVE100` on the isolated Module D stack produced a `249.00` paid order. After container recreation and automatic reseeding, both wallet balances, both transfer entries and the checkout debit, the order and its item snapshot, the coupon redemption and usage count, decremented stock, a pending cart item, and all ten seeded order items matched the captured database rows. The existing `db/verify-seed.ts` and `db/verify-preservation.ts` scripts passed after restoring the synthetic fixture baseline.

The independent automated results remain attributed to `dd2697d`. The demo funding verification is recorded separately in [Development demo funding](#development-demo-funding). Catalog mutation persistence was verified during [Module C's implementation and documentation review](module-c-api.md#catalog-seed-and-restart-evidence).

### Reproduce the automated checks

Use separate loopback-only projects and volumes. From the repository root, run the following in PowerShell.

```powershell
function Start-TransactionVerificationStack($Project, $WebPort, $DatabasePort) {
  @"
services:
  db:
    ports: !override
      - "127.0.0.1:${DatabasePort}:5432"
  web:
    ports: !override
      - "127.0.0.1:${WebPort}:3000"
  api:
    environment:
      PUBLIC_APP_ORIGIN: http://127.0.0.1:${WebPort}
"@ | docker compose -p $Project -f docker-compose.yml -f - up -d --build
}
Start-TransactionVerificationStack vulnmart-module-d-verify 13000 15433
Start-TransactionVerificationStack vulnmart-module-d-regression-b 13001 15434
Start-TransactionVerificationStack vulnmart-module-d-regression-c 13002 15435
```

Wait for `/api/` to return 200 on each origin. Run these commands from `app/api`.

```powershell
npm run build
npm test -- --runInBand
$env:MODULE_D_TEST_ORIGIN = 'http://127.0.0.1:13000'
$env:MODULE_D_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15433/vulnmart'
$env:MODULE_B_TEST_ORIGIN = 'http://127.0.0.1:13001'
$env:MODULE_B_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15434/vulnmart'
$env:MODULE_C_TEST_ORIGIN = 'http://127.0.0.1:13002'
$env:MODULE_C_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15435/vulnmart'
npm run test:e2e -- --runInBand
```

Each live suite is enabled by the pair of environment variables for its own isolated stack. The Module D suite uses disposable accounts and injects a temporary database trigger to verify checkout rollback. Run it only against a dedicated synthetic database.
