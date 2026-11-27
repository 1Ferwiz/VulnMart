# VulnMart

Advanced Cyber Security course project — Cairo University, Faculty of Engineering. A two-person team is building a marketplace for an authorized, isolated security laboratory. **Never deploy this application publicly, expose it through tunnels, or use real personal/payment data.**

## Current checkpoint

### Database and infrastructure foundation

The current schema has 18 application tables, five migrations, and 14 custom PostgreSQL `CHECK` constraints, including the avatar size constraint added in Module A. Docker Compose runs migrations and seeding automatically. A fresh database contains 9 synthetic users (1 ADMIN, 3 SELLER, 5 CUSTOMER), 9 wallets, 9 carts, 5 categories, 20 products, 15 reviews, 3 coupons, 5 orders, 10 order items, and 4 site settings. Seed integrity and preservation checks passed during backend verification.

### Module A — Accounts and Authentication

Backend, account UI, and assigned educational scenarios were integrated and merged into `main` at `1b1b803`. The integrated milestone includes the following features.

- Customer registration with transactional wallet and cart creation.
- Username/email login with Argon2id credential verification.
- Database-backed opaque cookie sessions and session authentication guard.
- Protected current-user endpoint, logout and logout-all.
- Change password with current-password verification, transactional password update and existing session revocation.
- Forgot password with Docker-internal Mailpit delivery, single-use reset tokens and transactional credential reset.
- Profile editing, authenticated avatar upload and retrieval, and password-confirmed soft account deletion.

See the [account API contract](docs/module-a-api.md), the [integrated Module A implementation summary](docs/module-a-implementation.md), and the [Module A Phase 0 controls](docs/module-a-threat-controls.md).

### Module B — Roles and Administration

| Milestone | Status |
|---|---|
| Backend merged | Nine guarded admin endpoints and one public configuration endpoint merged into `main` at `e45dd43` in PR #4 |
| Backend independently verified | NestJS build, 55/55 unit tests, and 7/7 end-to-end tests passed, with zero failures or skips. The isolated Docker stack connected to PostgreSQL with all nine seeded users. |
| Integration | Administration UI and educational scenario merged in PR #7 at `3134619`. Manual browser and security scenario verification remain pending. |

See the [Module B API contract](docs/module-b-api.md) and [Module B threat controls](docs/module-b-threat-controls.md).

### Module C — Catalog

| Milestone | Status |
|---|---|
| Backend merged | All 17 approved catalog routes merged into `main` at `1ff2381` in PR #5 |
| Backend independently verified | NestJS build succeeded and 74/74 automated tests passed with zero failures or skips. Both isolated Compose stacks started with healthy PostgreSQL databases, nine seeded users each, and successful migration and seed jobs. |
| Integration | Catalog UI and educational scenarios merged in PR #7 at `3134619`. Manual browser and security scenario verification remain pending. |

See the [catalog API contract](docs/module-c-api.md), [independent verification and reseed evidence](docs/module-c-api.md#verification), and [Module C threat controls](docs/module-c-threat-controls.md).

### Module D — Transactions

| Milestone | Status |
|---|---|
| Backend merged | All 10 transaction routes merged in PR #6 at `e6c0415` |
| Independently verified | At `dd2697d`, the NestJS build and all 85 automated tests passed with zero failures or skips. All three isolated Compose stacks started with healthy PostgreSQL databases, nine seeded users each, and successful migration and seed jobs. |
| Integration | Commerce UI and educational scenarios merged in PR #8 at `ab6d26c`. Manual browser and security scenario verification remain pending. |

Fresh fixture wallets start at zero. An opt-in development CLI can fund the two eligible demo wallets. See the [transactions API and verification record](docs/module-d-api.md), [demo funding instructions](docs/module-d-api.md#development-demo-funding), and [Module D threat controls](docs/module-d-threat-controls.md).

### Module E — Files and Data Management

The integrated A–D baseline at `ab6d26c` passed independent API and frontend Docker builds and 85/85 automated tests with zero failures or skips. It defines 50 routes including the diagnostic.

The Module E backend merged through PR #9 at `0f02d9e`. It adds seven upload, file manager, XML import, CSV export, and remote fetch routes. Independent verification at `3c591e1` passed the NestJS build and **94/94 automated tests** with no failures or skips. The review confirmed the existing database and the API-only `file_data` volume on normal Compose. The 23 dependency audit findings (19 moderate and four high) are deferred for separate assessment. See the [independent verification record](docs/module-e-api.md#module-e-independent-verification).

Module E frontend integration and the assigned educational scenario assessments remain pending. Manual frontend verification is deferred until all modules are integrated. See the [Module E API](docs/module-e-api.md) and [threat controls](docs/module-e-threat-controls.md).

### Module F — REST API

The Module F backend on `feature/backend-rest-api` exposes Swagger UI at `/api/docs` and OpenAPI JSON at `/api/docs-json`. It adds one deprecated read, `GET /api/v0/admin/users`, which requires an active administrator session. There are **58 application operations** and **60 named endpoints** including the documentation. Swagger assets are excluded.

All six functional backends (Modules A–F) are implemented and independently regression-tested. The run at `5c00450` passed **100/100 automated tests** across 15 suites with no failures or skips. Module E frontend integration, remaining educational scenario assessments, dedicated security verification, and manual browser verification including Swagger **Try it out** remain pending. Existing lint findings and 23 npm audit findings (19 moderate and four high) remain open. The original Phase 0 mapping is unavailable for complete verification. See the [Module F independent verification](docs/module-f-api.md#independent-verification).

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

From the repository root, start the entire application with **one command**. Compose starts the internal Mailpit service, waits for PostgreSQL, then automatically runs Prisma migrations and the idempotent seed before starting the API:

```powershell
docker compose up -d --build
docker compose ps -a
docker compose logs --tail=80 migrate
```

The one-off `migrate` service should show `Exited (0)`. The `db`, `mailpit`, `api`, and `web` services should be running. Compose applies migrations and seeds a fresh database automatically.

Open http://localhost:3000/ for the storefront and account UI. Check the API using the following command.

```powershell
Invoke-RestMethod http://localhost:3000/api/
docker compose exec db psql -U vulnmart -d vulnmart -c "\dt"
```

Expected on a fresh database: `{ "message": "VulnMart API connected to PostgreSQL", "userCount": 9 }`. PostgreSQL contains 18 application tables plus `_prisma_migrations`. Synthetic fixture accounts (`admin`, `seller1`–`seller3`, `customer1`–`customer5`) use the development-only password `VulnMartDemo123!`. Never reuse this fixture password for real accounts.

Stop with `docker compose down` (keeps database volume). Do not use `down -v` unless explicitly resetting disposable local data. Use `docker compose logs --tail=100 api` or `docker compose logs --tail=100 db` for troubleshooting. If port 3000 is occupied, stop the conflicting service. If startup fails, inspect `docker compose logs --tail=100 migrate`, `api`, and `web`; the API is gated on successful migration and seeding.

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
| Password hashing | Argon2id installed and verified on Windows and Alpine Docker |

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

Web publishes `127.0.0.1:3000`. PostgreSQL publishes `127.0.0.1:5433` for optional local DBeaver inspection. API, PostgreSQL and Mailpit communicate within vulnmart_network, and database data persists in postgres_data. Authentication uses opaque server-side cookie sessions. Passwords use Argon2id, and random session and reset tokens are stored as SHA-256 digests. Account avatars are stored in PostgreSQL as bounded WebP files so replacement and deletion are atomic. The planned general file manager uses dedicated local storage with database metadata.

Controllers handle HTTP, DTOs define input contracts, services implement business rules, guards handle authentication and authorization, and PrismaService handles data access. Add repositories only when they provide meaningful separation. Frontend uses feature modules and reusable UI, same-origin API calls.

## Repository map

- app/api/ — NestJS, Dockerfile, package manifest and lockfile
- app/api/src/infrastructure/database/ — Prisma service and module
- app/web/ — React/Vite, Nginx configuration, Dockerfile and lockfile
- db/schema.prisma — canonical database schema
- db/migrations/ — immutable applied SQL migration history
- docker-compose.yml — db, api, web, automatic one-off migrate/seed job
- db/seed.ts — idempotent synthetic fixtures
- db/verify-seed.ts and db/verify-preservation.ts — seed integrity and preservation checks
- docs/architecture.md — architectural decisions
- Planned deliverables: docs/threat-model.pdf, docs/ security reports, evidence/, tests/security/, Makefile, VULNS.md (controlled disclosure per course rules).

## Database

| Domain | Models |
|---|---|
| Identity | User, UserAvatar, Session, PasswordResetToken |
| Catalog | Category, Product, Review |
| Commerce | Cart, CartItem, Order, OrderItem |
| Finance | Wallet, WalletTransaction, Coupon, CouponRedemption |
| Files | StoredFile |
| Administration | AuditLog, SiteSetting |

Roles: CUSTOMER, SELLER, ADMIN. UUID primary keys, foreign keys, uniqueness, indexes, Decimal(12,2) for money, historical order price snapshots, and nullable User.deletedAt for soft deletion. One wallet/cart per user, at most one coupon redemption per order. SQL CHECK constraints cover catalog, quantities, totals, coupons, wallet amounts, file size and avatar size. Do not edit migrations already applied. Verify financial and cross-record rules in services as well. General file cleanup, BigInt JSON serialization and ledger consistency still require service implementation.

Internal development database URL: `postgresql://vulnmart:vulnmart_dev_only@db:5432/vulnmart` (synthetic local-only credentials; `db` resolves inside Docker, not Windows). Optional DBeaver: host `127.0.0.1`, port `5433`, database `vulnmart`, username `vulnmart`, password `vulnmart_dev_only`. Do not expose PostgreSQL or the intentionally vulnerable lab to a public network.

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

Review generated SQL for destructive changes before applying it. Normal Compose startup uses `prisma migrate deploy`. Rebuild API after schema changes: `docker compose up -d --build api`. Do not reset the database to resolve a migration conflict. Keep custom CHECK constraints in SQL migrations.

## Feature scope and implementation plan

| Module | Required functionality (scope) |
|---|---|
| A Accounts | Register, login/logout, email reset flow, change password, profile, avatar, account deletion |
| B Administration | Three roles, dashboard counts, user listing and details, role changes, ban/unban, audit logs, and admin and public settings |
| C Catalog | Public browsing and reviews, seller-owned products, admin category and review operations, and maintenance enforcement |
| D Commerce | Cart, checkout, coupons, orders/status, wallet transfers, CSV invoices |
| E Files | Upload, download, file manager, XML product import, CSV product export, restricted URL fetch |
| F API | Versioned JSON REST /api/v1, login, Swagger, legacy /api/v0 |

Course targets include at least 30 endpoints, at least 10 tables, three roles with seeded accounts, a browser UI, a documented application port, automatic migrations and seeding, both contributors visible, and reproducible builds. The current backend meets the endpoint, table, role, and automatic initialization targets. The A–D UIs are integrated. Manual browser verification and the required Makefile targets `up`, `down`, `seed`, and `sec-test` remain pending.

## Security course workflow

Phase 0: threat model and selection of 8 required and 12 elective scenarios. Selection is complete in the team threat model; export and controlled manifest handling remain pending. Phase 1: implement working lab, document and verify each selected scenario independently, then tag v1-vulnerable. Phase 2: authorized black-box/SAST assessment and evidence/report. Phase 3: remediate, regression test, tag v2-patched. Phase 4: competition under course rules.

Preserve the agreed selection IDs R1–R8 and E1, E8, E11, E16, E20, E29, E31, E32, E36, E37, E42, E43. Consult the team threat model for the authoritative descriptions. Run local checks with synthetic fixtures and follow the course rules for evidence and manifest access.

## Next tasks

1. Review the Module F backend and continue with remaining assignment modules.
2. Integrate the Module E UI and complete manual browser verification during final integration. See the [Module E API contract](docs/module-e-api.md).
3. Add course evidence, Makefile targets (`up`, `down`, `seed`, `sec-test`), threat-model export, controlled manifest, and separate Phase 3 network-level regression tests.
4. Complete the vulnerable-lab assessment, remediation, regression testing and release tags in course order.

## Agreed team ownership

| Owner | Responsibilities |
|---|---|
| Alfred — Backend | All NestJS modules A–F, PostgreSQL/Prisma, migrations, seed data, authentication, authorization, API contracts, Swagger, backend tests and backend Docker integration |
| Teammate — Frontend | All React/TypeScript UI for modules A–F, routing, reusable components, forms, client state, API integration, responsive layouts, error/loading states, frontend testing and web Docker integration |
| Both | Agree API contracts, integrate and review changes, perform authorized local security testing, prepare evidence and course deliverables |

### Frontend teammate: start here

Accept the private collaborator invitation, install Git and Node.js 24 LTS, and use VS Code if preferred. Use Docker Desktop for full-stack integration. `main` includes integrated Modules A–D and the Module E backend.

To start Module E frontend work, create a frontend branch from a checkout containing the Module E backend.

```powershell
git clone https://github.com/1Ferwiz/VulnMart.git
cd VulnMart
git switch -c feature/frontend-files main
cd app/web
npm ci
npm run dev -- --host 127.0.0.1
```

If the repository is already cloned, start in the repository root and omit the `git clone` / `cd VulnMart` lines. Work primarily in `app/web/`; backend code and the Prisma database belong to the backend owner. You **can start the React UI without Docker or completed APIs**, using separate synthetic mock fixtures.

Open the Vite development URL printed in the terminal (normally `http://127.0.0.1:5173`). Its `/api` proxy targets the running localhost Nginx stack at `127.0.0.1:3000`. Use relative `/api/...` paths for both Vite and the Docker-served app.

### Frontend deliverables

- The shared layout, routes, UI components, and typed API client merged with Module A. Extend them as new modules are integrated.
- Module A includes integrated registration, login/logout, password reset and change, profile editing, avatar, and account deletion screens.
- B: admin dashboard, users, role management, ban/unban, audit records and settings.
- C: product listing, search/filter/sort/pagination, detail/reviews and seller CRUD forms.
- D: cart, checkout/coupon UI, order list/details/status, wallet and transfer forms, invoice download.
- E: file manager, upload/download, XML product import, CSV export and remote file request UI.
- F: integrate versioned REST endpoints as supplied by backend; backend owner maintains Swagger and legacy API.
- Final: browser integration for all three roles, responsive/accessibility checks, build verification and frontend regression tests.

Use feature-based organization under src/; proposed folders are features/, components/, lib/ and types/. Keep mock fixtures separate and replace them with real API calls as contracts become available. Do not invent endpoint URLs or response schemas as final contracts. Do not store session tokens in localStorage; the authentication backend manages cookie sessions. UI role checks are for usability, not a replacement for server authorization. Coordinate any lab-specific behavior with the backend owner and authorized course scope.

For each feature, agree HTTP method/path, request/response DTOs, error statuses, role permissions, and pagination before connecting real API calls. The existing `/api/` endpoint is a database diagnostic. The versioned account routes are documented in the [Module A API contract](docs/module-a-api.md). Keep mock and real response shapes aligned. Before each frontend PR run `npm run build` and `npm run lint` from `app/web/`; after frontend changes, test the full Docker build from the repository root with `docker compose up -d --build web` and open `http://127.0.0.1:3000/`. The frontend developer owns the React implementation, commits on a feature branch, and opens a PR to `main`.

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

Run API unit tests from `app/api` after `npm ci` with `npm test -- --runInBand`. The [Module D verification instructions](docs/module-d-api.md#verification) document the isolated live Compose suites. Run the frontend build from `app/web` after `npm ci` with `npm run build`. Do not commit node_modules, dist, real credentials, .env secrets, raw personal data, or private handoff notes. Keep course materials and manifest access consistent with instructor rules.

## Definition of done

A feature has a working API and relevant UI, validated inputs and documented expected behavior, tests, migration/seed updates if needed, and a reviewed commit. Security lab scenarios additionally require isolated reproducible evidence and later remediation tests. Update this README when setup steps change.
