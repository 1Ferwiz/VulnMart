# Module F REST API

Module F completes the assignment's functional REST API scope. The existing v1 JSON operations and session login are reused. The application has 56 v1 operations, one v0 operation, and one database diagnostic. The two documentation URLs bring the total to 60 named endpoints. Swagger supporting assets are excluded.

| Method and path | Contract |
|---|---|
| `GET /api/docs` | Swagger UI with local assets, served through Nginx. |
| `GET /api/docs-json` | OpenAPI 3.0 JSON with all 58 application operations. |
| `GET /api/v0/admin/users` | Deprecated JSON user list for active administrators. |

## Swagger on the local lab

Open `http://127.0.0.1:3000/api/docs` or use the loopback origin configured for your Compose project. Sign in through the existing storefront or the v1 login operation on that exact scheme, host, and port. The API sets the `vm_session` cookie. The browser sends it on same-origin requests. Use a single host throughout, since `localhost` and `127.0.0.1` have distinct browser cookie scopes.

The UI describes the session cookie scheme. Browsers control the `Cookie` and `Origin` headers. Use the existing session and a trusted origin for mutations. Standalone HTTP clients must send the current session cookie and the allowed `Origin` where the operation requires one. `PUBLIC_APP_ORIGIN` overrides the default loopback origins. The docs and assets are served inside the local lab, with external validation and persisted Swagger authorization disabled.

The spec describes current runtime routes, request fields, response shapes, role checks, pagination, mutation origins, maintenance behavior, uploads, downloads, CSV, and relevant error statuses. The existing integrated lab controls govern access. The documentation lists supported public response fields, and some integrated lab routes can return additional fields. OpenAPI cannot express every account, resource, or settings-dependent condition. The operations include notes where runtime checks matter. Nginx can return an HTML `413` page when it rejects the request before it reaches NestJS.

HTTP automation verifies the HTML, CSS, scripts, generated JSON, and representative contracts through Nginx. Browser interaction with Swagger's **Try it out** remains pending. Manual frontend verification is deferred until all modules are integrated.

## Deprecated administrator user list

`GET /api/v0/admin/users` requires a valid session for an active administrator. It uses `ListUsersDto` and `AdminUsersService.list()`, the same input and safe row projection used by the v1 user list. It remains available in marketplace maintenance. This read requires no mutation `Origin`.

Parameters are optional. `page` defaults to 1 and accepts integers from 1 to 9007199254740991. `limit` defaults to 20 and accepts 1–100. `search` accepts up to 254 characters and matches username or email case-insensitively. The `role` filter accepts `ADMIN`, `SELLER`, or `CUSTOMER`. The `status` filter accepts `ACTIVE`, `BANNED`, or `DELETED`. Sort using `sortBy` (`createdAt`, `username`, or `email`) and `sortOrder` (`asc` or `desc`). The defaults are `createdAt` and `desc`. The ID breaks ties in the requested direction.

| Status | Result |
|---|---|
| `200` | `{ data, pagination: { page, limit, total, totalPages } }`. Each user row has `id`, `username`, `email`, `role`, `isBanned`, `deletedAt`, `avatarUrl`, `createdAt`, and `updatedAt`. |
| `400` | Invalid or unknown query parameters. |
| `401` | Missing, invalid, expired, or revoked session, or unavailable account. |
| `403` | Valid session for a non-admin account. |

Successful v0 responses have `Cache-Control: no-store`, an RFC 9745 `Deprecation` date, and a `Link` to `/api/v1/admin/users` with the `successor-version` relation. OpenAPI marks the operation deprecated.

## Phase 0 attribution and project status

Assignment §6.2 calls for a versioned JSON API with login, documentation, and an older API version. The course identifies E31 as an older-version access-control scenario. The Module B implementation notes place E31 in Module F's administration area. The project handoff and original team Phase 0 model were unavailable locally, so the exact original mapping could not be verified. The functional legacy endpoint enforces session and administrator checks. See the [Module B implementation notes](module-b-implementation.md).

All six functional backends (Modules A–F) are implemented and independently regression-tested. Module E frontend integration, remaining educational scenario assessments, dedicated security verification, and final manual browser verification remain pending.

## Verification

### Independent verification

The independent run used `feature/backend-rest-api` at `5c00450750c874d469328165e1804ed5bf5f89ff`, based on `0f02d9e`.

| Check | Independent result |
|---|---|
| Installation and build | `npm ci` and the NestJS build succeeded. Prisma Client 6.19.3 generated successfully after correcting the local target directory. |
| Unit tests | 66/66 across nine suites in 1.95 seconds. |
| End-to-end tests | 34/34 across six suites in 10.289 seconds. Module B 6/6, Module C 8/8, Module D 8/8, Module E 5/5, Module F 6/6, and database diagnostic 1/1. |
| Total | 100/100 across 15 suites, with no failures or skips. |
| Isolated Compose | Each project returned nine synthetic users before testing. PostgreSQL and Mailpit were healthy, and all four migration containers exited 0. The projects were brought down with their volumes retained. |
| Normal Compose | The rebuild retained the existing PostgreSQL container and the `postgres_data` and `file_data` volumes. PostgreSQL and Mailpit were healthy, the API and web were running, and the migration container exited 0. All five existing migrations were applied with none pending. Seeding succeeded and retained the initialized catalog. The API diagnostic returned 14 users. |
| Swagger and endpoints | Nginx configuration validation passed. Swagger UI returned HTTP 200 and OpenAPI JSON was retrieved successfully. The independent count was 58 application operations and 60 named endpoints including both documentation URLs. |

Initial Prisma generation targeted the repository-root `node_modules`. The independent run used a temporary copy of the existing schema inside `app/api` to generate into `app/api/node_modules`, then removed the copy. The checked-in source and schema required no changes.

The isolated projects were `vulnmart-f-independent`, `vulnmart-f-independent-b`, `vulnmart-f-independent-c`, and `vulnmart-f-independent-d`, in web port order 13300–13303 and database port order 15600–15603. A separate read-only check during documentation review confirmed that the normal public catalog reports 20 products.

The final source review compared the branch with `origin/main` at `0f02d9e`. The 20 existing controller, DTO, and pagination files differ only in Swagger metadata and related imports. Existing services, guards, validation rules, Prisma schema, migrations, seeds, React code, and tests were preserved.

### Implementation-time verification

Implementation-time checks used `feature/backend-rest-api` based on `0f02d9e`. The independent Module E checkpoint remains recorded separately. See the [Module E verification history](module-e-api.md#verification).

| Check | Implementation result |
|---|---|
| Dependencies and build | `npm ci` and Prisma Client 6.19.3 generation succeeded. NestJS and the Compose image builds passed. The only new direct dependency is `@nestjs/swagger@11.4.8`, compatible with the locked NestJS 11.2.11. Existing locked package versions were retained. |
| Scoped ESLint | The check used no automatic fixes. It reported 16 findings already present at the base commit and zero new findings. |
| Existing unit tests | 66/66 across nine suites in 3.372 seconds. |
| Existing E2E tests | 28/28 across five suites in 11.988 seconds. Module B 6/6, Module C 8/8, Module D 8/8, Module E 5/5, database diagnostic 1/1. |
| Module F E2E tests | 6/6 across one suite in 0.931 seconds. Covered Swagger HTML and assets through Nginx, JSON and the exact operation inventory, API metadata, legacy v1 response parity for administrators, access denials, and query and maintenance behavior. |
| Total | 100/100 passed across the runs, with no failures or skips. |
| Isolated infrastructure | Four diagnostics each returned nine synthetic users. PostgreSQL and Mailpit were healthy in all four projects, and all migration containers exited 0. Seed integrity passed. All four preservation checks passed and restored the original values. File storage was empty after E2E cleanup. |
| Normal infrastructure | Compose rebuilt successfully and retained the existing PostgreSQL container, database volume, and file volume. Nginx validation passed. All five migrations were applied with none pending, and the seed job exited 0. The API returned 14 users and 20 products. User, product, stored-file, and wallet ledger row fingerprints matched before and after startup. |

The install reported 23 dependency audit findings, with 19 moderate and four high, for separate assessment.

The verification projects were `vulnmart-f-verify` (Modules E and F), `vulnmart-f-reg-b`, `vulnmart-f-reg-c`, and `vulnmart-f-reg-d`. The corresponding loopback web ports were 13200–13203. All four projects were stopped with both volumes retained. Module F's suite uses `MODULE_F_TEST_ORIGIN` with an isolated loopback origin. The normal lab stays on port 3000.
