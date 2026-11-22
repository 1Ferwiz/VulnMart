# VulnMart

Advanced Cyber Security course project — Cairo University, Faculty of Engineering. A two-person team is building a marketplace for an authorized, isolated security laboratory. **Never deploy this application publicly, expose it through tunnels, or use real personal/payment data.**

## Current checkpoint — 22 November 2026

Database foundation completed at commit `68cd5db`. Four migrations applied, 17 application tables, 13 custom PostgreSQL CHECK constraints, all 17 Prisma client delegates verified, and the NestJS diagnostic endpoint successfully queried PostgreSQL. React/Nginx and NestJS scaffolds build in Docker. No functional marketplace features, seeded accounts, or intentional vulnerability demonstrations have been completed yet. Next step: 17.1, install and verify Argon2id, then seed data and automate startup.

## Getting started (Windows PowerShell)

Install Git, Docker Desktop with Linux containers and Compose v2, and optionally VS Code and Node.js 24 LTS for local development. Docker Desktop must be running. Accept the private GitHub collaborator invitation first.

```powershell
git clone https://github.com/1Ferwiz/VulnMart.git
cd VulnMart
git switch main
git fetch origin
git merge --ff-only origin/main
docker version
docker compose version
```

From the repository root, initialize the database before starting the application:

```powershell
docker compose up -d db
docker compose run --rm --build migrate npx prisma migrate deploy --schema=/app/db/schema.prisma
docker compose up -d --build
docker compose ps
```

Open http://localhost:3000/ for the frontend scaffold. Check the API:

```powershell
Invoke-RestMethod http://localhost:3000/api/
docker compose exec db psql -U vulnmart -d vulnmart -c "\dt"
```

Expected on a fresh database: API message 'VulnMart API connected to PostgreSQL', userCount 0, 18 tables including _prisma_migrations. No login credentials exist yet. Database migrations and seeding are not automatically run by normal startup at this checkpoint.

Stop with `docker compose down` (keeps database volume). Do not use `down -v` unless explicitly resetting disposable local data. Use `docker compose logs --tail=100 api` or `docker compose logs --tail=100 db` for troubleshooting. If port 3000 is occupied, stop the conflicting service. If a fresh API starts before migrations finish, apply migrations then restart API.

## Technology and versions

| Component | Version / configuration |
|---|---|
| Node.js | 24 Alpine Docker image; local development tested on 24.13.1 |
| NestJS | 11, declared ^11.0.1 |
| Backend TypeScript | ^5.7.3 |
| Prisma CLI and Client | exactly 6.19.3; do not upgrade independently |
| PostgreSQL | 16 Alpine |
| React / React DOM | ^19.3.1 |
| Vite | ^8.3.6 |
| Frontend TypeScript | ~7.0.2 |
| Nginx | stable-alpine |
| Tests | Jest 30, Supertest 7 (backend dependencies) |
| Password hashing | Argon2id planned, not installed yet |

Package manifests and committed package-lock.json files are authoritative for dependency resolution. Use npm ci, not npm update. Docker tags are currently mutable; exact image digest pinning remains a release task.

## Architecture

Modular monolith, feature-based organization, SOLID where useful, dependency injection, separation of concerns. See [architecture notes](docs/architecture.md).

```mermaid
flowchart LR
  B[Local browser] -->|127.0.0.1:3000| W[Nginx / React]
  W -->|API requests| A[NestJS :3000]
  A -->|Prisma| D[(PostgreSQL :5432)]
  M[Migration tool] --> D
```

Only the web container publishes a host port, bound to loopback. API and database communicate within vulnmart_network. Database data persists in postgres_data. Authentication will use opaque server-side cookie sessions, not JWTs. Store password hashes and hashes of random session/reset tokens, not plaintext secrets. File bytes will use dedicated local storage; database stores metadata.

Controllers handle HTTP, DTOs define input contracts, services implement business rules, guards handle authentication and authorization, and PrismaService handles data access. Add repositories only when they provide meaningful separation. Frontend uses feature modules and reusable UI, same-origin API calls.

## Repository map

- app/api/ — NestJS, Dockerfile, package manifest and lockfile
- app/api/src/infrastructure/database/ — Prisma service and module
- app/web/ — React/Vite, Nginx configuration, Dockerfile and lockfile
- db/schema.prisma — canonical database schema
- db/migrations/ — immutable applied SQL migration history
- docker-compose.yml — db, api, web, migrate (tools profile)
- docs/architecture.md — architectural decisions
- Planned deliverables: docs/threat-model.pdf, docs/ security reports, evidence/, tests/security/, Makefile, VULNS.md (controlled disclosure per course rules).

## Database

| Domain | Models |
|---|---|
| Identity | User, Session, PasswordResetToken |
| Catalog | Category, Product, Review |
| Commerce | Cart, CartItem, Order, OrderItem |
| Finance | Wallet, WalletTransaction, Coupon, CouponRedemption |
| Files | StoredFile |
| Administration | AuditLog, SiteSetting |

Roles: CUSTOMER, SELLER, ADMIN. UUID primary keys, foreign keys, uniqueness, indexes, Decimal(12,2) for money, historical order price snapshots, nullable User.deletedAt for planned soft deletion. One wallet/cart per user, at most one coupon redemption per order. Thirteen SQL CHECK constraints cover catalog, quantities, totals, coupons, wallet amounts and file size. Do not edit migrations already applied. Verify financial and cross-record rules in services as well. Account deletion, physical file cleanup, BigInt JSON serialization and ledger consistency still require service implementation.

Internal development database URL: postgresql://vulnmart:vulnmart_dev_only@db:5432/vulnmart (synthetic local-only credentials; db hostname resolves inside Docker, not Windows).

### Schema changes

Coordinate schema edits with teammate. From app/api:

```powershell
npm ci
$env:DATABASE_URL="postgresql://vulnmart:vulnmart_dev_only@db:5432/vulnmart"
npx prisma format --schema ../../db/schema.prisma
npx prisma validate --schema ../../db/schema.prisma
cd ..\..
docker compose run --rm --build migrate npx prisma migrate dev --schema=/app/db/schema.prisma --name descriptive_name --create-only
```

Review generated SQL for destructive changes before applying with migrate deploy as above. Rebuild API after schema changes: `docker compose up -d --build api`. Do not reset the database to resolve a migration conflict. Keep custom CHECK constraints in SQL migrations.

## Feature scope and implementation plan

| Module | Required functionality (planned) |
|---|---|
| A Accounts | Register, login/logout, email reset flow, change password, profile, avatar, account deletion |
| B Administration | Three roles, user listing, role changes, ban/unban, audit log, site settings |
| C Catalog | Seller product CRUD, categories, search/filter/sort/pagination, details and reviews |
| D Commerce | Cart, checkout, coupons, orders/status, wallet transfers, CSV invoices |
| E Files | Upload/download, CSV/JSON/XML import, export, URL fetch |
| F API | Versioned JSON REST /api/v1, login, Swagger, legacy /api/v0 |

Course targets: at least 30 endpoints, 10 application tables, 3 roles with seeded accounts, browser UI, one documented host port, automatic migrations and seed on docker compose up, both contributors visible, reproducible builds. Required Makefile targets: up, down, seed, sec-test. The database table minimum is already met; other targets still require work.

## Security course workflow

Phase 0: threat model and selection of 8 required and 12 elective scenarios. Selection is complete in the team threat model; export and controlled manifest handling remain pending. Phase 1: implement working lab, document and verify each selected scenario independently, then tag v1-vulnerable. Phase 2: authorized black-box/SAST assessment and evidence/report. Phase 3: remediate, regression test, tag v2-patched. Phase 4: competition under course rules.

Preserve the agreed selection IDs: R1–R8; E1, E8, E11, E16, E20, E29, E31, E32, E36, E37, E42, E43. Consult the team threat model for the authoritative descriptions. Do not publish exploit instructions or the sealed manifest prematurely. No selected scenario is verified as implemented at this checkpoint. Test only the local lab with synthetic fixtures; do not weaken unrelated controls. Verify that existing database constraints and intended lab scenarios are compatible before declaring completion.

## Next tasks

1. Install and test Argon2id locally and in Docker; use consistent verification in auth.
2. Implement idempotent synthetic seed: admin, seller and customer accounts, wallets/carts, categories/products, reviews/orders/coupons and site settings. Never reset existing balances on routine startup.
3. Automate migration and seeding with health/dependency ordering.
4. Implement modules A–F and frontend workflows incrementally; agree API contracts first.
5. Add tests, evidence, Makefile, threat-model export and controlled manifest; verify requirements and clean-clone startup.
6. Complete assessment, remediation and release tags in course order.

## Agreed team ownership

| Owner | Responsibilities |
|---|---|
| Alfred — Backend | All NestJS modules A–F, PostgreSQL/Prisma, migrations, seed data, authentication, authorization, API contracts, Swagger, backend tests and backend Docker integration |
| Teammate — Frontend | All React/TypeScript UI for modules A–F, routing, reusable components, forms, client state, API integration, responsive layouts, error/loading states, frontend testing and web Docker integration |
| Both | Agree API contracts, integrate and review changes, perform authorized local security testing, prepare evidence and course deliverables |

### Frontend teammate: start here

Work primarily in app/web. You do not need to implement backend services or modify the database. You can start immediately using synthetic mock data while backend endpoints are being built.

```powershell
git switch main
git fetch origin
git merge --ff-only origin/main
git switch -c feature/frontend-foundation
cd app/web
npm ci
npm run dev -- --host 127.0.0.1
```

Open the local Vite URL printed in the terminal (normally http://localhost:5173). This is a development-only server, not the final application port. Use mocked responses until the backend contract is available; coordinate a localhost-only Vite API proxy with the backend owner for integration. The Docker release uses same-origin relative API URLs and only port 3000.

Frontend deliverables (all planned):

- Foundation: responsive layout, navigation, route structure, reusable form/table/card components, typed API client, loading and error handling.
- A: registration, login/logout, password reset/change, profile edit, avatar, account deletion.
- B: admin dashboard, users, role management, ban/unban, audit records and settings.
- C: product listing, search/filter/sort/pagination, detail/reviews and seller CRUD forms.
- D: cart, checkout/coupon UI, order list/details/status, wallet and transfer forms, invoice download.
- E: file manager, upload/download, CSV/JSON/XML import, export and remote file request UI.
- F: integrate versioned REST endpoints as supplied by backend; backend owner maintains Swagger and legacy API.
- Final: browser integration for all three roles, responsive/accessibility checks, build verification and frontend regression tests.

Use feature-based organization under src/; proposed folders are features/, components/, lib/ and types/. Keep mock fixtures separate and replace them with real API calls as contracts become available. Do not invent endpoint URLs or response schemas as final contracts. Do not store session tokens in localStorage; the backend will manage cookie sessions. UI role checks are for usability, not a replacement for server authorization. Coordinate any lab-specific behavior with the backend owner and authorized course scope.

For each feature, agree method/path, request/response types, errors, role permissions and pagination before integration. Keep mock and real responses compatible. Run npm run build and npm run lint from app/web before opening a frontend PR. To test the integrated Docker build, return to the repository root and run docker compose up -d --build web, then open http://localhost:3000/. Both teammates retain ownership of their own commits.

## Collaboration

Work on feature branches, not directly on main. Pull before starting, stage only intended files and make small descriptive commits. Open a PR for teammate review.

```powershell
git switch main
git fetch origin
git merge --ff-only origin/main
git switch -c feature/your-task
# Edit and test
git status --short
git add path/to/changed-file
git commit -m "feat(module): describe change"
git push -u origin feature/your-task
```

Run API tests from app/api after npm ci with `npm test -- --runInBand`; run frontend build from app/web after npm ci with `npm run build`. Existing scaffold tests may need updating to match the asynchronous diagnostic service. Do not claim tests pass without running them. Do not commit node_modules, dist, real credentials, .env secrets, raw personal data, or private handoff notes. Keep course materials and manifest access consistent with instructor rules.

## Definition of done

A feature has a working API and relevant UI, validated inputs and documented expected behavior, tests, migration/seed updates if needed, and a reviewed commit. Security lab scenarios additionally require isolated reproducible evidence and later remediation tests. Update this README when setup steps change.
