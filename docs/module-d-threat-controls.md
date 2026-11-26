# Module D threat controls

Module D implements the functional backend. The teammate owns the UI, frontend integration, and assigned educational scenarios. The original Phase 0 threat model was unavailable locally, so Module D scenario IDs and threat mappings could not be verified against it. The approved inventory stays in the [project README](../README.md#security-course-workflow).

| Surface | Control and expected behavior |
|---|---|
| Cart, orders, and invoices | Session identity scopes cart reads and writes and invoice and order lookup. Cart and order listing require the customer role. A valid order ID owned by someone else returns 404. |
| Wallet and transfer | Wallet reads expose the caller's balance and ledger. Transfers revalidate the active parties, lock affected wallets in a stable order, and commit both balances and both ledger entries together. Amounts are validated and checked against database precision. |
| Checkout and coupons | The customer and session are revalidated inside the transaction. Cart, seller state, stock, coupon use, and wallet funds are synchronized before writes. Totals use Decimal arithmetic from database values. Checkout commits the order snapshots, stock deductions, payment, coupon redemption, and cart clearing together. |
| Administrative fulfillment | The admin role, origin, and active session are required. The paid state machine prevents skipping steps and updating unpaid orders to paid. Effective changes commit with an audit record. |
| Invoice rendering | The CSV contains stored order information and omits customer contact details. The writer quotes fields, doubles embedded quotes, neutralizes spreadsheet formula-like text, and uses the order UUID in a fixed attachment filename. |
| Maintenance and trusted origin | All commerce routes except admin status updates use the maintenance guard. Protected writes, including PUT, require an accepted origin. The request body interceptor and DTO checks reject unexpected fields. |

Independent verification at `dd2697d` passed all 85 automated tests, including eight Module D end-to-end checks. These cover role and ownership checks, invalid input, concurrent checkout and transfers, coupon limits, late-transaction rollback, status audit records, invoice output, and maintenance. See the [verification and persistence record](module-d-api.md#verification).

The manual development funding CLI requires explicit opt-in and the loopback VulnMart development database. It matches the two synthetic customer fixtures, locks eligible wallets, and commits the balance increment and matching credit together. Isolated verification confirmed rollback, repeat-run safety, preservation of existing balances and ledger history, and reseed retention. See the [demo funding instructions and results](module-d-api.md#development-demo-funding).

Frontend integration should render display strings as text and preserve monetary values as strings for exact display. The separate Phase 3 network-level regression deliverable remains pending.
