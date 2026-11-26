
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
- `AdminModule` owns dashboard counts, user moderation, the Module B audit viewer, and editable settings. Mutations revalidate the actor inside the database transaction. Role changes, bans, profile role writes, and account deletion share an active-administrator lock and check. Account rows synchronize those operations with session issuance and password recovery.
- `AuditModule` exports `AuditService`. Pass the existing Prisma transaction to `record` when the audit event must commit with the associated write. Callers supply structured metadata and the actor, action, and entity identifiers.
- `SettingsModule` exports `SettingsPolicyService` and `MaintenanceGuard` and serves public configuration. `AuthModule` consumes the registration policy in its account-creation transaction. Module B publishes the maintenance flag. HTTP enforcement is deferred until Modules C–E attach `@UseGuards(MaintenanceGuard)` to designated catalog, commerce, and file routes. Those guarded routes will return `503` during maintenance. Administration, authentication, account recovery, and public settings remain available.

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

Module B's backend is complete and independently verified in an isolated Docker stack with PostgreSQL and all nine seed users. The teammate still owns the administration UI, API integration, and the assigned educational scenario. Full module integration requires review and testing of those pieces. See the [API contract and test results](module-b-api.md).

## Security Lab
The Phase 0 threat model identifies 20 security scenarios for the assignment.
The [Module A implementation summary](module-a-implementation.md) describes the integrated account checkpoint. The [Module B threat controls](module-b-threat-controls.md) cover administration, authorization, and integrity.

Each vulnerability must have a distinct root cause, a reference
in VULNS.md, and a reproducible security test.

Phase 3 will remediate the vulnerabilities while preserving
normal application functionality.
