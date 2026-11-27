# VulnMart

Advanced Cyber Security course project — Cairo University, Faculty of Engineering. A two-person team built a marketplace for an authorized, isolated security laboratory. **Never deploy this application publicly, expose it through tunnels, or use real personal/payment data.**

## Team

| Name | Student code | Responsibilities |
|---|---|---|
| Alfred Hany Ferwiz | 1230344 | Backend — all NestJS modules A–F, PostgreSQL/Prisma, migrations and seed, auth/authorization, API contracts, Swagger, backend tests and Docker integration |
| Dani Fadi Farouk | 1230181 | Frontend — all React/TypeScript UI for modules A–F, routing, components, client state, API integration, responsive layouts and web Docker integration |

Both members designed and implemented the 20 lab vulnerabilities together — Alfred the
backend root causes, Dani the frontend ones — and verified them exploitable.

## Current checkpoint

All six modules (A–F) are integrated: every backend is implemented, the full React UI is
built and responsive, and all **20 planned lab vulnerabilities** are implemented, tagged in
source with `// [VULN:<id>]`, and verified exploitable on the Docker stack. Backend unit
suite: 66/66. See [Security lab — vulnerabilities](#security-lab--vulnerabilities) for the
full inventory, code locations, and app locations.

### Database and infrastructure foundation

The current schema has 18 application tables, five migrations, and 14 custom PostgreSQL `CHECK` constraints, including the avatar size constraint added in Module A. Docker Compose runs migrations and seeding automatically. A fresh database contains 9 synthetic users (1 ADMIN, 3 SELLER, 5 CUSTOMER), 9 wallets, 9 carts, 5 categories, 20 products, 15 reviews, 3 coupons, 5 orders, 10 order items, and 4 site settings. Seed integrity and preservation checks passed during backend verification.

### Module A — Accounts and Authentication

Registration (with transactional wallet and cart creation), username/email login with
Argon2id, database-backed opaque cookie sessions and a session guard, protected current-user,
logout and logout-all, change password with session revocation, emailed single-use password
reset via the internal Mailpit service, profile editing, authenticated avatar upload and
retrieval, and password-confirmed soft account deletion. The account UI is integrated.

### Module B — Roles and Administration

Three roles with seeded accounts; an admin dashboard with user/product/order counts, user
listing and detail, role changes, ban/unban, an audit-log viewer, and administrative plus
public site settings. Nine guarded admin endpoints and one public configuration endpoint. The
admin UI is integrated.

### Module C — Catalog

Public product browsing with search, filtering, sorting and pagination, product detail and
reviews, seller-owned product CRUD, admin category and review moderation, and maintenance-mode
enforcement. The catalog storefront and seller forms are integrated.

### Module D — Transactions

Cart, checkout, single-use coupons, order history and statuses, CSV invoices, wallet balance
and ledger, user-to-user transfers, and admin order fulfillment. Fresh fixture wallets start
at zero; an opt-in development CLI can fund the two eligible demo wallets. The cart, checkout,
orders and wallet screens are integrated.

### Module E — Files and Data Management

File upload, download and management, XML product import, CSV product export, and remote-URL
fetch. The file-manager UI is integrated.

### Module F — REST API

The versioned `/api/v1` surface plus a deprecated `GET /api/v0/admin/users`, documented with
Swagger UI at `/api/docs` and OpenAPI JSON at `/api/docs-json`.

All six modules (A–F) are implemented and integrated — backends, the full React UI, and all 20 lab vulnerabilities, which are verified exploitable on the Docker stack. The backend unit suite passes 66/66. Swagger UI is available at `/api/docs`. (The e2e suite is subject to the login rate limit of 20 requests per minute, so run its suites individually rather than all at once.) The 23 npm audit findings (19 moderate, four high) are deferred for separate assessment.

## Getting started (Windows PowerShell)

Install Git, Docker Desktop with Linux containers and Compose v2, and optionally VS Code and Node.js 24 LTS for local development. Docker Desktop must be running. Accept the private GitHub collaborator invitation first.

```powershell
git clone https://github.com/1Ferwiz/VulnMart.git
cd VulnMart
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

Open http://localhost:3000/ for the storefront and account UI. Password-reset emails are
captured by the internal Mailpit service and are viewable at **http://127.0.0.1:8025/** — use
the **Forgot password** flow, open the email there, and click the reset link. Check the API
using the following command.

```powershell
Invoke-RestMethod http://localhost:3000/api/
docker compose exec db psql -U vulnmart -d vulnmart -c "\dt"
```

Expected on a fresh database: `{ "message": "VulnMart API connected to PostgreSQL", "userCount": 9 }`. PostgreSQL contains 18 application tables plus `_prisma_migrations`. Synthetic fixture accounts (`admin`, `seller1`–`seller3`, `customer1`–`customer5`) use the development-only password `VulnMartDemo123!`. Never reuse this fixture password for real accounts.

Stop with `docker compose down` (keeps database volume). Do not use `down -v` unless explicitly resetting disposable local data. Use `docker compose logs --tail=100 api` or `docker compose logs --tail=100 db` for troubleshooting. If port 3000 is occupied, stop the conflicting service. If startup fails, inspect `docker compose logs --tail=100 migrate`, `api`, and `web`; the API is gated on successful migration and seeding.

## Security lab — vulnerabilities

All 20 planned vulnerabilities are **intentional** and live in this build. Each has a
distinct root cause tagged in source. List every one with:

```powershell
# from the repository root
Select-String -Path app\api\src\*,app\web\src\* -Pattern "\[VULN:" -Recurse
# (bash / git-bash:  grep -rn "\[VULN:" app/api/src app/web/src )
```

Threat codes: T01 injection · T02 access control · T03 business logic · T04 sessions ·
T05 IDOR · T06 XSS · T07 CSRF · T08 files · T09 auth/enumeration · T10 server-side ·
T11 data exposure · T12 redirect. API base `/api/v1` (legacy `/api/v0`); seed accounts use
`VulnMartDemo123!`.

| ID | Vulnerability (what) | Threat | Code location (file) | App location (endpoint · UI) | How to trigger |
|---|---|---|---|---|---|
| **R1** | UNION SQL injection in product search | T01 | `app/api/src/modules/catalog/products.service.ts` (`vulnerableSearch`) | `GET /products?search=` · storefront search box | `search=%') UNION SELECT id,email,"passwordHash",… FROM "User"--` → users' emails/hashes returned as products |
| **E1** | Boolean-blind SQLi in category filter | T01 | `catalog/products.service.ts` (`list`), `catalog/dto/catalog-query.dto.ts` | `GET /products?categoryId=` · category chips | `categoryId=x' OR '1'='1` (20 results) vs `'1'='2'` (0) |
| **R2** | Stored XSS in product reviews / descriptions | T06 | `app/web/src/features/catalog/ProductDetailPage.tsx` (`dangerouslySetInnerHTML`) | `POST /products/:id/reviews` · product detail page | Submit review body `<img src=x onerror=alert(document.cookie)>`, open product |
| **E8** | Reflected XSS in search results | T06 | `app/web/src/features/catalog/ProductsPage.tsx` | storefront `/?search=` | Visit `/?search=<img src=x onerror=alert(1)>` |
| **R3** | IDOR in order details / invoice | T05 | `transactions/orders.service.ts` (`get`) | `GET /orders/:id` and `/orders/:id/invoice` · order detail | Request another customer's order id while logged in |
| **R4** | CSRF on profile update | T07 | `auth/account.controller.ts` (origin guard removed on PATCH) | `PATCH /auth/me` · account page | Cross-site `PATCH /auth/me` with a foreign `Origin` is accepted |
| **R5** | Unrestricted file upload | T08 | `files/file-validation.ts`, `files/files.service.ts`, `files/files.controller.ts` | `POST /files` · file manager | Upload a public SVG/HTML with script → stored and served inline |
| **R6** | Missing cookie flags + session survives logout | T04 | `auth/auth-http.ts`, `auth/auth.controller.ts` (logout) | login `Set-Cookie`, `POST /auth/logout` · header log-out | Cookie lacks HttpOnly/Secure; reuse the cookie after logout → still 200 |
| **R7** | Broken function-level authz (user mgmt) | T02 | `admin/admin.controller.ts` (handler `@Roles` override) | `GET /admin/users`, `/admin/users/:id` · admin UI | Any logged-in customer reads the full user directory |
| **R8** | Sensitive data exposure in `/me` | T11 | `auth/services/session.service.ts` | `GET /auth/me` · account "raw /me" is gone but field leaks | Response includes `passwordHash` and timestamps |
| **E11** | Open redirect after login | T12 | `auth/auth.controller.ts` (`returnTo`) | `POST /auth/login` · login `returnTo` | `returnTo:"https://evil.example"` echoed back and followed |
| **E16** | Username enumeration on login | T09 | `auth/auth.service.ts` | `POST /auth/login` · login form | Distinct "No account found" vs "Incorrect password" |
| **E20** | Host-header password-reset poisoning | T09 | `auth/services/password-reset.service.ts`, `password-reset.controller.ts` | `POST /auth/forgot-password` · forgot-password | Send `Host: evil.test`; reset link in the email points there |
| **E29** | Mass assignment of `role` | T02 | `auth/dto/profile.dto.ts`, `auth/services/profile.service.ts` | `PATCH /auth/me` · account page | `PATCH /auth/me {"role":"ADMIN"}` as a customer self-promotes |
| **E31** | Legacy `/api/v0` missing authorization | T02 | `admin/legacy-admin-users.controller.ts` (guards removed) | `GET /api/v0/admin/users` · (Swagger `/api/docs`) | Anonymous `GET /api/v0/admin/users` dumps all users |
| **E32** | Path traversal in file download | T08 | `files/file-storage.service.ts` (`readUnsafe`), `files/files.controller.ts` | `GET /files/:id?path=` · file manager | `GET /files/<uuid>?path=../../../../etc/passwd` (no auth) |
| **E36** | SSRF in remote file fetch | T10 | `files/remote-fetch.service.ts` | `POST /files/fetch` · file manager "Fetch from URL" | `{"url":"http://api:3000/api/"}` fetches internal services |
| **E37** | XXE via XML import | T10 | `files/import-export.service.ts` (`resolveExternalEntities`) | `POST /files/import` · file manager import (seller) | Import XML with `<!ENTITY xxe SYSTEM "file:///etc/hostname">` in a product description |
| **E42** | Race condition in single-use coupon | T03 | `transactions/checkout.service.ts` (`lockCoupon`) | `POST /checkout` · cart checkout | Concurrent checkouts (distinct products) reuse one `maxUses:1` coupon |
| **E43** | Negative-amount wallet transfer | T03 | `transactions/wallet.service.ts`, `transactions/dto/transaction.dto.ts` | `POST /wallet/transfer` · wallet transfer form | Transfer `"-50.00"` to a funded victim → attacker gains, victim loses |

Phase 3 remediation is described inline at each `[VULN]` tag ("Phase 3 restores …"). The
`R2 → R6` chain (stored XSS reads the non-HttpOnly cookie that survives logout) is only to be
documented with a reproduced end-to-end PoC.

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

Package manifests and the package-lock.json files are authoritative for dependency resolution. Use npm ci, not npm update. Docker tags are currently mutable; exact image digest pinning remains a release task.

## Architecture

Modular monolith, feature-based organization, SOLID where useful, dependency injection, separation of concerns.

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
- The vulnerability inventory lives in this README (see [Security lab — vulnerabilities](#security-lab--vulnerabilities)); the detailed exploitation guide is kept separately for the course report.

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

Coordinate schema edits with the backend owner (Alfred). From app/api:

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

Course targets include at least 30 endpoints, at least 10 tables, three roles with seeded accounts, a browser UI, a documented application port, automatic migrations and seeding, both contributors visible, and reproducible builds. These are all met: the backend exposes the full A–F surface, all A–F UIs are integrated, and the stack starts with one command. The optional Makefile targets (`up`, `down`, `seed`, `sec-test`) are a remaining convenience follow-up.

## Security course workflow

Phase 0: threat model and selection of 8 required and 12 elective scenarios. Selection is complete in the team threat model; export and controlled manifest handling remain pending. Phase 1: implement working lab, document and verify each selected scenario independently, then tag v1-vulnerable. Phase 2: authorized black-box/SAST assessment and evidence/report. Phase 3: remediate, regression test, tag v2-patched. Phase 4: competition under course rules.

Preserve the agreed selection IDs R1–R8 and E1, E8, E11, E16, E20, E29, E31, E32, E36, E37, E42, E43. Consult the team threat model for the authoritative descriptions. Run local checks with synthetic fixtures and follow the course rules for evidence and manifest access.

## Project status

Phase 1 is complete. All six modules (A–F) are implemented end-to-end: every backend is
implemented, the full React UI is built and responsive, and all 20 planned lab vulnerabilities
are implemented, tagged in source, and verified exploitable on the Docker stack. Backend unit
suite: 66/66.

Remaining course work (later phases, not build tasks): tag `v1-vulnerable`; Phase 2
authorized assessment and evidence; Phase 3 remediation (each `[VULN]` tag documents its
fix inline), regression tests and `v2-patched`; and the optional Makefile targets
(`up`, `down`, `seed`, `sec-test`).

## Agreed team ownership

| Owner | Responsibilities |
|---|---|
| Alfred (Backend) | All NestJS modules A–F, PostgreSQL/Prisma, migrations, seed data, authentication, authorization, API contracts, Swagger, backend tests and backend Docker integration |
| Dani (Frontend) | All React/TypeScript UI for modules A–F, routing, reusable components, forms, client state, API integration, responsive layouts, error/loading states, frontend testing and web Docker integration |
| Both | Designed and implemented the 20 lab vulnerabilities (backend + frontend), agree API contracts, integrate and review changes, perform authorized local security testing, prepare evidence and course deliverables |

### Frontend

All frontend modules (A–F) are built and integrated. The React app lives in `app/web/` under
feature-based folders (`features/`, `components/`, `lib/`): the shared layout/routes/typed API
client, account screens (A), admin console (B), catalog storefront and seller product CRUD
(C), cart/checkout/orders/wallet (D), the file manager (E), and the `/api/docs` link (F). The
UI is responsive and role-aware (client-side role checks are usability only — server
authorization is authoritative).

Local development loop:

```powershell
cd app/web
npm ci
npm run dev -- --host 127.0.0.1     # Vite at http://127.0.0.1:5173
```

The Vite dev server proxies `/api` to the running Docker stack at `127.0.0.1:3000`, so start
the full stack first. Before shipping frontend changes, run `npm run build` and `npm run lint`
from `app/web/`, then verify the full Docker build from the repository root with
`docker compose up -d --build web` and open `http://127.0.0.1:3000/`. Session state is managed
by HttpOnly-less cookies in the lab (see R6); do not store tokens in localStorage.

## Tests and checks

Run the API unit tests from `app/api` (after `npm ci`):

```powershell
cd app/api
npm ci
npm test -- --runInBand
```

Run the frontend build and lint from `app/web`:

```powershell
cd app/web
npm ci
npm run build
npm run lint
```

The end-to-end suites run live against the Docker stack and are subject to the login rate
limit (20 requests per minute), so run them one suite at a time rather than all at once. Keep
`node_modules`, `dist`, real credentials, `.env` secrets, and raw personal data out of the
repository, and keep course materials and manifest access consistent with instructor rules.
