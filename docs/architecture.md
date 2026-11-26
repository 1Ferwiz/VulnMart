
# VulnMart Architecture

## Architectural Style
Modular Monolith with feature-based organization.

## Technology Stack
- Frontend: React, TypeScript, Vite
- Backend: NestJS, TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Authentication: Server-side sessions with HTTP cookies
- Deployment: Docker Compose
- Reverse Proxy: Nginx

## Design Principles
- SOLID
- Separation of Concerns
- Dependency Injection
- High Cohesion and Low Coupling
- Clear module boundaries
- Automated testing

## Backend Responsibilities
- Controllers: HTTP request/response handling
- Services: Application and business logic
- Repositories: Data access where appropriate
- Guards: Authentication and authorization
- DTOs: Input contracts and validation
- Infrastructure: Database and external integrations

## Frontend Organization
Feature-based modules with shared reusable UI components.

## Shared backend features

- `AuthModule` exports `SessionAuthGuard`, `RolesGuard` and `AuthOriginGuard`. Controllers authenticate first, then apply role metadata with `@Roles([Role.ADMIN])` or another explicit role list. Resource ownership remains a service-level check for feature modules.
- `AdminModule` owns dashboard counts, user moderation, the shared administrative audit viewer, and editable settings. It exports transactional administrator authorization for catalog moderation. Role changes, bans, profile role writes, and account deletion share an active-administrator lock and check. Account rows synchronize those operations with session issuance and password recovery.
- `AuditModule` exports `AuditService`. Pass the existing Prisma transaction to `record` when the audit event must commit with the associated write. Callers supply structured metadata and the actor, action, and entity identifiers.
- `SettingsModule` exports `SettingsPolicyService` and `MaintenanceGuard` and serves public configuration. `AuthModule` consumes the registration policy in its account-creation transaction. Module C guards public catalog, seller, and customer review routes. Module D guards carts, checkout, order reads and invoices, and wallet operations. Administration, account recovery, authentication, and public settings remain available. Module E will attach the guard to its designated file routes.

## Catalog

- `CatalogModule` provides public products, categories, and reviews, seller-owned product management, and admin category and review operations. Protected mutations derive the actor from the session and revalidate account role and session inside the transaction. Seller and review author IDs come from the session.
- Public visibility requires both an active product and an active seller account with the seller role. PostgreSQL applies literal search, filters, ordering, and pagination. Rating filters compare total rating points against the requested minimum times review count, and sorting uses the high-precision database average. Response projections round the displayed rating and preserve monetary precision with two-decimal price strings.
- Products are deactivated in place, retaining ownership, reviews, cart links, and historical order snapshots. Review creation and edits lock the seller and product while checking availability. Category writes use the existing administrator transaction lock for case-insensitive names. Row locks and the product foreign key protect concurrent category assignment and deletion.
- Category mutations and review moderation write audit events in the same transaction. The shared admin viewer lists Module B and Module C events.
- Module D checks availability and deducts stock at checkout. Module E will handle storage and retrieval for the local image references accepted by the catalog.

### Catalog initialization

The seed takes a PostgreSQL transaction-level advisory lock before checking the 20 fixed fixture product IDs. If all are present, it skips category, product, and review upserts, preserving API changes such as category renames and deleted reviews. If any fixed product ID is missing, the seed upserts catalog fixtures and reviews together. The identity, coupon, order history, and settings seed steps still run separately. The ID check assumes fixture products keep their rows under logical deletion. See the [seed limitations and restart evidence](module-c-api.md#catalog-seed-and-restart-evidence).

## Transactions

`TransactionsModule` reuses the shared authorization, audit, pagination, and maintenance components. Cart mutations derive ownership from the session and lock the cart row. Checkout takes that same cart lock, validates seller and product state, and locks inventory rows in ID order before the coupon and wallet rows. The order, stock, funds, ledger, redemption, and cart updates commit together. Wallet transfers lock active parties and then wallet rows in stable ID order. Retryable database conflicts retry the complete transaction.

Checkout and wallet operations calculate amounts with Prisma Decimal and enforce database precision. Orders keep historical item names and prices. Paid status changes commit with an administrative audit record. Invoice responses use the stored order snapshots and are generated in memory. Module D uses the existing schema and seed. The seed creates fresh wallets with zero balance and preserves existing balances, ledger entries, carts, stock, coupon usage, and orders. The standalone demo CLI funds eligible synthetic wallets on explicit opt-in by committing a balance increment and ledger credit together. See the [development funding instructions](module-d-api.md#development-demo-funding).

## Deployment
- Frontend: Nginx container
- Backend: NestJS container
- PostgreSQL is reachable inside the Docker network at `db:5432`. Docker publishes it to the host at `127.0.0.1:5433` for local DBeaver access. The host binding is loopback-only.
- Session state: Server-side persistent storage
- Account avatars: Bounded, normalized image bytes in PostgreSQL. The user row and image update in one transaction.
- Password reset mail: Mailpit in the Docker network for the local lab
- Nginx serves the application and proxies `/api/` on the host at `127.0.0.1:3000`.

The current Prisma schema and SQL migration history define 18 application tables, five migrations, and 14 custom PostgreSQL `CHECK` constraints. Prisma tracks applied migrations in `_prisma_migrations`.

## Integration status

Module B's independently verified backend is merged into `main` at `e45dd43`. Module C's backend passed 74 automated tests during independent verification of `56d1519` and merged into `main` at `1ff2381` through PR #5. Module D's 10 backend routes passed independent verification at `dd2697d` on `feature/backend-transactions`, with 85 automated tests passing. Across Modules A–D there are 49 versioned routes and one database diagnostic. The teammate still owns the administration, catalog, and transactions UI, API integration, and assigned educational scenarios. See the [Module B independent results](module-b-api.md#independent-local-verification), [Module C verification](module-c-api.md#verification), and [Module D verification](module-d-api.md#verification).

## Security Lab
The Phase 0 threat model identifies 20 security scenarios for the assignment.
The [Module A implementation summary](module-a-implementation.md) describes the integrated account checkpoint. The [Module B threat controls](module-b-threat-controls.md) cover administration, authorization, and integrity. The [Module C threat controls](module-c-threat-controls.md) cover catalog validation, ownership, public data projections, and audit and maintenance behavior.
The [Module D threat controls](module-d-threat-controls.md) cover order ownership, wallet and checkout integrity, coupons, fulfillment, and CSV invoice handling.

Each vulnerability must have a distinct root cause, a reference
in VULNS.md, and a reproducible security test.

Phase 3 will remediate the vulnerabilities while preserving
normal application functionality.
