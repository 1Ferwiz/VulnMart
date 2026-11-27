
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
- `SettingsModule` exports `SettingsPolicyService` and `MaintenanceGuard` and serves public configuration. `AuthModule` consumes the registration policy in its account-creation transaction. Module C guards public catalog, seller, and customer review routes. Module D guards carts, checkout, order reads and invoices, and wallet operations. Module E guards all seven file routes. Administration, account recovery, authentication, and public settings remain available.

## Catalog

- `CatalogModule` provides public products, categories, and reviews, seller-owned product management, and admin category and review operations. Protected mutations derive the actor from the session and revalidate account role and session inside the transaction. Seller and review author IDs come from the session.
- The functional catalog implements active-product and active-seller visibility, literal search, filtering, ordering, and pagination. Rating filters compare total rating points against the requested minimum times review count. Response projections round displayed ratings and preserve monetary precision. The integrated catalog also includes intentional lab behavior covered by the [integrated catalog summary](module-c-implementation.md).
- Products are deactivated in place, retaining ownership, reviews, cart links, and historical order snapshots. Review creation and edits lock the seller and product while checking availability. Category writes use the existing administrator transaction lock for case-insensitive names. Row locks and the product foreign key protect concurrent category assignment and deletion.
- Category mutations and review moderation write audit events in the same transaction. The shared admin viewer lists Module B and Module C events.
- Module D checks availability and deducts stock at checkout. Module E serves public raster images through the existing `/api/v1/files/{id}` references accepted by the catalog.

### Catalog initialization

The seed takes a PostgreSQL transaction-level advisory lock before checking the 20 fixed fixture product IDs. If all are present, it skips category, product, and review upserts, preserving API changes such as category renames and deleted reviews. If any fixed product ID is missing, the seed upserts catalog fixtures and reviews together. The identity, coupon, order history, and settings seed steps still run separately. The ID check assumes fixture products keep their rows under logical deletion. See the [seed limitations and restart evidence](module-c-api.md#catalog-seed-and-restart-evidence).

## Transactions

`TransactionsModule` reuses the shared authorization, audit, pagination, and maintenance components. Cart mutations derive ownership from the session and lock the cart row. Checkout takes that same cart lock, validates seller and product state, and locks inventory rows in ID order before the coupon and wallet rows. The order, stock, funds, ledger, redemption, and cart updates commit together. Wallet transfers lock active parties and then wallet rows in stable ID order. Retryable database conflicts retry the complete transaction.

Checkout and wallet operations calculate amounts with Prisma Decimal and enforce database precision. Orders keep historical item names and prices. Paid status changes commit with an administrative audit record. Invoice responses use the stored order snapshots and are generated in memory. Module D uses the existing schema and seed. The seed creates fresh wallets with zero balance and preserves existing balances, ledger entries, carts, stock, coupon usage, and orders. The standalone demo CLI funds eligible synthetic wallets on explicit opt-in by committing a balance increment and ledger credit together. See the [development funding instructions](module-d-api.md#development-demo-funding).

## Files and data management

`FilesModule` stores metadata in `StoredFile` and contents under opaque keys on the API-only `file_data` volume. Downloads authorize the metadata record before reading bytes. Image uploads are decoded and normalized. Documents are private attachments. XML import reuses catalog validation and transaction authorization, and CSV export uses the existing invoice cell formatter. Remote fetch requires explicitly approved URLs and a bounded response from a validated destination. See the [file API contract](module-e-api.md).

## REST API and documentation

The NestJS bootstrap generates OpenAPI from the controller and DTO metadata. Nginx forwards `/api/docs`, `/api/docs-json`, and the Swagger assets through the existing proxy. Swagger uses the same loopback origin and browser-managed `vm_session` as the storefront. The deprecated `GET /api/v0/admin/users` delegates to the existing admin user list service and checks the current session and administrator role. See the [Module F API contract](module-f-api.md).

## Deployment
- Frontend: Nginx container
- Backend: NestJS container
- PostgreSQL is reachable inside the Docker network at `db:5432`. Docker publishes it to the host at `127.0.0.1:5433` for local DBeaver access. The host binding is loopback-only.
- Session state: Server-side persistent storage
- Account avatars: Bounded, normalized image bytes in PostgreSQL. The user row and image update in one transaction.
- Module E file contents: `file_data` mounted at `/var/lib/vulnmart/files` in the API container. Keep both `postgres_data` and `file_data` when retaining files across container recreation.
- Password reset mail: Mailpit in the Docker network for the local lab
- Nginx serves the application and proxies `/api/` on the host at `127.0.0.1:3000`.

The current Prisma schema and SQL migration history define 18 application tables, five migrations, and 14 custom PostgreSQL `CHECK` constraints. Prisma tracks applied migrations in `_prisma_migrations`.

## Integration status

Module B's backend merged at `e45dd43`. Module C passed 74 independent automated tests at `56d1519` and merged through PR #5 at `1ff2381`. Module D passed 85 independent automated tests at `dd2697d` and merged through PR #6 at `e6c0415`. PR #7 integrated the administration and catalog UIs and lab scenarios at `3134619`. PR #8 integrated the commerce UI and lab scenarios at `ab6d26c`. The integrated A–D baseline independently passed 85 automated tests at that checkpoint. See the [Module B results](module-b-api.md#independent-local-verification), [Module C results](module-c-api.md#verification), and [Module D results](module-d-api.md#verification).

Module E merged through PR #9 at `0f02d9e`. Independent verification at `3c591e1` passed all 94 automated tests. It confirmed the normal `file_data` volume, retention of the existing PostgreSQL container and database, and five applied migrations with none pending. The earlier isolated remote-fetch and file-persistence checks are recorded separately. See the [Module E verification record](module-e-api.md#verification).

The Module F branch has 56 v1 operations, one v0 operation, and one database diagnostic. The independent run at `5c00450` verified all 58 application operations in OpenAPI and 60 named endpoints including the documentation URLs. All six functional backends are implemented and independently regression-tested. The run passed 100/100 automated tests across 15 suites. See the [Module F independent verification](module-f-api.md#independent-verification).

Module E frontend integration, remaining educational scenario assessments, and dedicated security verification remain pending. Manual browser verification, including Swagger **Try it out**, is deferred until all modules are integrated. The original Phase 0 mapping remains unavailable for complete verification. Existing lint findings and 23 npm audit findings (19 moderate and four high) remain open.

## Security Lab
The Phase 0 threat model identifies 20 security scenarios for the assignment.
The [Module A implementation summary](module-a-implementation.md) describes the integrated account checkpoint. The [Module B threat controls](module-b-threat-controls.md) cover administration, authorization, and integrity. The [Module C threat controls](module-c-threat-controls.md) cover catalog validation, ownership, public data projections, and audit and maintenance behavior.
The [Module D threat controls](module-d-threat-controls.md) cover order ownership, wallet and checkout integrity, coupons, fulfillment, and CSV invoice handling.
The [Module E threat controls](module-e-threat-controls.md) cover the file manager, XML import, CSV export, and restricted remote fetching. The earlier control documents retain historical functional-backend evidence. The integrated lab includes deliberately introduced behavior documented in the Module A–D implementation summaries.

Each vulnerability must have a distinct root cause, a reference
in VULNS.md, and a reproducible security test.

Phase 3 will remediate the vulnerabilities while preserving
normal application functionality.
