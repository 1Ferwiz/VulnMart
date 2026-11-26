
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
- `SettingsModule` exports `SettingsPolicyService` and `MaintenanceGuard` and serves public configuration. `AuthModule` consumes the registration policy in its account-creation transaction. Module C applies the maintenance guard to public catalog routes, seller operations, and customer review writes. Administration, authentication, account recovery, and public settings remain available. Modules D and E will attach the guard to their designated routes.

## Catalog

- `CatalogModule` provides public products, categories, and reviews, seller-owned product management, and admin category and review operations. Protected mutations derive the actor from the session and revalidate account role and session inside the transaction. Seller and review author IDs come from the session.
- Public visibility requires both an active product and an active seller account with the seller role. PostgreSQL applies literal search, filters, ordering, and pagination. Rating filters compare total rating points against the requested minimum times review count, and sorting uses the high-precision database average. Response projections round the displayed rating and preserve monetary precision with two-decimal price strings.
- Products are deactivated in place, retaining ownership, reviews, cart links, and historical order snapshots. Review creation and edits lock the seller and product while checking availability. Category writes use the existing administrator transaction lock for case-insensitive names. Row locks and the product foreign key protect concurrent category assignment and deletion.
- Category mutations and review moderation write audit events in the same transaction. The shared admin viewer lists Module B and Module C events. Startup uses stable fixture product IDs to recognize an initialized catalog, so renamed categories and deleted reviews survive reseeding.
- Module D will check availability and deduct stock at checkout. Module E will handle storage and retrieval for the local image references accepted by the catalog.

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

Module B's independently verified backend is merged into `main` at `e45dd43`. The Module C backend is implemented and verified on `feature/backend-catalog`. The teammate still owns the administration and catalog UI, API integration, and assigned educational scenarios. See the [Module B contract and independent results](module-b-api.md) and [Module C contract and verification](module-c-api.md).

## Security Lab
The Phase 0 threat model identifies 20 security scenarios for the assignment.
The [Module A implementation summary](module-a-implementation.md) describes the integrated account checkpoint. The [Module B threat controls](module-b-threat-controls.md) cover administration, authorization, and integrity.

Each vulnerability must have a distinct root cause, a reference
in VULNS.md, and a reproducible security test.

Phase 3 will remediate the vulnerabilities while preserving
normal application functionality.
