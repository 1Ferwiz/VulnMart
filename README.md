# VulnMart

Advanced Cyber Security course project — Cairo University, Faculty of Engineering. A two-person team is building a marketplace for an authorized, isolated security laboratory. **Never deploy this application publicly, expose it through tunnels, or use real personal/payment data.**

## Current checkpoint — 26 November 2026

### Database and infrastructure foundation

Completed and merged into main. Four migrations, 17 application tables, 13 custom PostgreSQL CHECK constraints, Argon2id password hashing, automatic migration and seeding, and Docker Compose integration are established. The idempotent synthetic seed provides 9 users (1 ADMIN, 3 SELLER, 5 CUSTOMER), 9 wallets, 9 carts, 5 categories, 20 products, 15 reviews, 3 coupons, 5 orders, 10 order items, and 4 site settings. Seed integrity and preservation tests passed during foundation verification.

### Module A — Accounts and Authentication (in progress)

Implemented on `feature/backend-auth` through commit `9423978`:

- Customer registration with transactional wallet and cart creation.
- Username/email login with Argon2id credential verification.
- Database-backed opaque cookie sessions and session authentication guard.
- Protected current-user endpoint, logout and logout-all.
- Change password with current-password verification, transactional password update and existing session revocation.

The latest reported local verification passed the backend build and 55 unit tests across 6 suites. All planned change-password HTTP integration milestones passed. PostgreSQL checks confirmed Argon2id-format password storage and revocation of both previous test sessions, with a newly authenticated session remaining active. Real database rollback on failure and concurrent authentication integration tests remain pending.

Remaining Module A functionality: forgot/reset password by emailed token, profile editing, avatar upload and account deletion. The final frontend API contract has not been released.

This checkpoint is a partial functional authentication baseline, not the completed vulnerable release. Selected vulnerability requirements remain separately tracked and are not verified as complete.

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

From the repository root, start the entire application with **one command**. Compose waits for PostgreSQL, then automatically runs the four Prisma migrations and the idempotent seed before starting the API:

```powershell
docker compose up -d --build
docker compose ps -a
docker compose logs --tail=80 migrate
```

The one-off `migrate` service should show `Exited (0)`; `db`, `api`, and `web` should be running. No manual migration or seed step is needed for a fresh clone.

Open http://localhost:3000/ for the frontend scaffold. Check the API:

```powershell
Invoke-RestMethod http://localhost:3000/api/
docker compose exec db psql -U vulnmart -d vulnmart -c "\dt"
```

Expected on a fresh database: `{ "message": "VulnMart API connected to PostgreSQL", "userCount": 9 }`. PostgreSQL contains 17 application tables plus `_prisma_migrations`. Synthetic fixture accounts (`admin`, `seller1`–`seller3`, `customer1`–`customer5`) use the development-only password `VulnMartDemo123!`; **backend login is implemented on `feature/backend-auth`; availability depends on the checked-out branch**. Never reuse this fixture password for real accounts.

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

Web publishes `127.0.0.1:3000`; PostgreSQL also publishes `127.0.0.1:5433` for optional local DBeaver inspection, **not** for remote access. API and database communicate within vulnmart_network. Database data persists in postgres_data. Authentication on the feature branch uses opaque server-side cookie sessions, not JWTs. Passwords use Argon2id and random session tokens are stored as SHA-256 hashes. Reset-token handling remains planned. File bytes will use dedicated local storage; database stores metadata.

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
| Identity | User, Session, PasswordResetToken |
| Catalog | Category, Product, Review |
| Commerce | Cart, CartItem, Order, OrderItem |
| Finance | Wallet, WalletTransaction, Coupon, CouponRedemption |
| Files | StoredFile |
| Administration | AuditLog, SiteSetting |

Roles: CUSTOMER, SELLER, ADMIN. UUID primary keys, foreign keys, uniqueness, indexes, Decimal(12,2) for money, historical order price snapshots, nullable User.deletedAt for planned soft deletion. One wallet/cart per user, at most one coupon redemption per order. Thirteen SQL CHECK constraints cover catalog, quantities, totals, coupons, wallet amounts and file size. Do not edit migrations already applied. Verify financial and cross-record rules in services as well. Account deletion, physical file cleanup, BigInt JSON serialization and ledger consistency still require service implementation.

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
| B Administration | Three roles, user listing, role changes, ban/unban, audit log, site settings |
| C Catalog | Seller product CRUD, categories, search/filter/sort/pagination, details and reviews |
| D Commerce | Cart, checkout, coupons, orders/status, wallet transfers, CSV invoices |
| E Files | Upload/download, CSV/JSON/XML import, export, URL fetch |
| F API | Versioned JSON REST /api/v1, login, Swagger, legacy /api/v0 |

Course targets: at least 30 endpoints, 10 application tables, 3 roles with seeded accounts, browser UI, one documented host port, automatic migrations and seed on docker compose up, both contributors visible, reproducible builds. Required Makefile targets: up, down, seed, sec-test. The database-table, 3-role fixture, and automatic-init requirements are met; other targets still require work.

## Security course workflow

Phase 0: threat model and selection of 8 required and 12 elective scenarios. Selection is complete in the team threat model; export and controlled manifest handling remain pending. Phase 1: implement working lab, document and verify each selected scenario independently, then tag v1-vulnerable. Phase 2: authorized black-box/SAST assessment and evidence/report. Phase 3: remediate, regression test, tag v2-patched. Phase 4: competition under course rules.

Preserve the agreed selection IDs: R1–R8; E1, E8, E11, E16, E20, E29, E31, E32, E36, E37, E42, E43. Consult the team threat model for the authoritative descriptions. Do not publish exploit instructions or the sealed manifest prematurely. No selected scenario is verified as implemented at this checkpoint. The partial authentication baseline does not qualify as the v1-vulnerable release; scenario implementation review, isolated verification and evidence remain pending. Test only the local lab with synthetic fixtures; do not weaken unrelated controls. Verify that existing database constraints and intended lab scenarios are compatible before declaring completion.

## Next tasks

1. Backend: complete Module A (forgot/reset password, profile editing, avatar upload and account deletion), review outstanding verification and course requirements, agree the API contract before UI integration, then continue with modules B–F.
2. Frontend: build the React foundation and feature screens using clearly separated mock fixtures until endpoints exist.
3. Add functional and security tests, evidence, Makefile targets (`up`, `down`, `seed`, `sec-test`), threat-model export and controlled manifest.
4. Complete the vulnerable-lab assessment, remediation, regression testing and release tags in course order.

## Agreed team ownership

| Owner | Responsibilities |
|---|---|
| Alfred — Backend | All NestJS modules A–F, PostgreSQL/Prisma, migrations, seed data, authentication, authorization, API contracts, Swagger, backend tests and backend Docker integration |
| Teammate — Frontend | All React/TypeScript UI for modules A–F, routing, reusable components, forms, client state, API integration, responsive layouts, error/loading states, frontend testing and web Docker integration |
| Both | Agree API contracts, integrate and review changes, perform authorized local security testing, prepare evidence and course deliverables |

### Frontend teammate: start here

**Prerequisites:** accept the private collaborator invitation, install Git and Node.js 24 LTS; use VS Code if preferred. Docker Desktop is needed for full-stack integration but **not** for initial frontend-only work. The backend foundation PR has merged into `main`; the authentication feature branch is not yet merged.

On a new computer, run:

```powershell
git clone https://github.com/1Ferwiz/VulnMart.git
cd VulnMart
git switch main
git pull --ff-only origin main
git switch -c feature/frontend-foundation
cd app/web
npm ci
npm run dev -- --host 127.0.0.1
```

If the repository is already cloned, start in the repository root and omit the `git clone` / `cd VulnMart` lines. Work primarily in `app/web/`; backend code and the Prisma database belong to the backend owner. You **can start the React UI without Docker or completed APIs**, using separate synthetic mock fixtures.

Open the Vite URL printed in the terminal (normally `http://127.0.0.1:5173`). This is a development server, **not** the release URL. The current `vite.config.ts` has no API proxy; do not assume `/api` works on port 5173. Use mock responses initially. For later live integration, coordinate a localhost-only Vite proxy to the running Nginx stack (`127.0.0.1:3000`) and use relative `/api/...` paths. The Docker-served app uses `http://127.0.0.1:3000`.

Frontend deliverables (all planned):

- Foundation: responsive layout, navigation, route structure, reusable form/table/card components, typed API client, loading and error handling.
- A: registration, login/logout, password reset/change, profile edit, avatar, account deletion.
- B: admin dashboard, users, role management, ban/unban, audit records and settings.
- C: product listing, search/filter/sort/pagination, detail/reviews and seller CRUD forms.
- D: cart, checkout/coupon UI, order list/details/status, wallet and transfer forms, invoice download.
- E: file manager, upload/download, CSV/JSON/XML import, export and remote file request UI.
- F: integrate versioned REST endpoints as supplied by backend; backend owner maintains Swagger and legacy API.
- Final: browser integration for all three roles, responsive/accessibility checks, build verification and frontend regression tests.

Use feature-based organization under src/; proposed folders are features/, components/, lib/ and types/. Keep mock fixtures separate and replace them with real API calls as contracts become available. Do not invent endpoint URLs or response schemas as final contracts. Do not store session tokens in localStorage; the authentication backend manages cookie sessions. UI role checks are for usability, not a replacement for server authorization. Coordinate any lab-specific behavior with the backend owner and authorized course scope.

For each feature, agree HTTP method/path, request/response DTOs, error statuses, role permissions, and pagination before connecting real API calls. The existing `/api/` endpoint is a database diagnostic. Versioned authentication endpoints are partially implemented on `feature/backend-auth`. Continue using synthetic frontend mocks until the Module A API contract is agreed and delivered. Keep mock and real response shapes aligned. Before each frontend PR run `npm run build` and `npm run lint` from `app/web/`; after frontend changes, test the full Docker build from the repository root with `docker compose up -d --build web` and open `http://127.0.0.1:3000/`. The frontend developer owns `app/web` changes, commits on a feature branch, and opens a PR to `main`; avoid direct changes to `main`.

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
