# Module B administration API

Module B provides dashboard counts, user moderation, audit history, and marketplace settings. The paths below are full paths on the Docker-served origin, normally `http://127.0.0.1:3000` or `http://localhost:3000`.

## Request conventions

- All `/api/v1/admin` endpoints require a valid `vm_session` cookie for an active `ADMIN`. Sign in with `POST /api/v1/auth/login`. For browser calls, use relative URLs and `credentials: 'same-origin'`.
- Send PATCH bodies as `application/json`. PATCH requests require the accepted `Origin`, which browsers send automatically. Local HTTP clients should send the origin explicitly. The default allowed origins are `http://localhost:3000` and `http://127.0.0.1:3000`. `PUBLIC_APP_ORIGIN` overrides that list. Use the same host throughout the session.
- All endpoints on this page return `200 OK` with JSON on success. Dates in responses serialize as UTC ISO 8601 timestamps. `:id` values on user routes are UUIDs. Additional PATCH body properties are rejected.

| Method | Path | Response |
|---|---|---|
| GET | `/api/v1/admin/dashboard` | Dashboard counts |
| GET | `/api/v1/admin/users` | Paginated users |
| GET | `/api/v1/admin/users/:id` | User |
| PATCH | `/api/v1/admin/users/:id/role` | User |
| PATCH | `/api/v1/admin/users/:id/ban` | User |
| GET | `/api/v1/admin/audit-logs` | Paginated audit events |
| GET | `/api/v1/admin/settings` | `{ "data": Setting[] }` |
| GET | `/api/v1/admin/settings/:key` | Setting |
| PATCH | `/api/v1/admin/settings/:key` | Setting |
| GET | `/api/v1/settings/public` | Public configuration. No session required. |

| Status | Meaning |
|---|---|
| `400` | Invalid UUID, body, query parameter, date range, or setting value |
| `401` | Missing, invalid, expired, or revoked session, or unavailable account |
| `403` | Insufficient permissions or disallowed request origin |
| `404` | Missing user, missing setting, or unsupported setting key |
| `409` | Self-modification through an admin user route, soft-deleted target, final-admin protection, or read-only setting |

Nest errors include `statusCode` and `message`. `message` can be a string or an array of validation messages. `error` can hold the status label. For example, an authenticated seller requesting `/api/v1/admin/users` receives `{"statusCode":403,"message":"Insufficient permissions","error":"Forbidden"}`.

## Dashboard

`GET /api/v1/admin/dashboard` takes no parameters. A fresh synthetic database returns the following counts.

```json
{
  "users": {
    "total": 9,
    "active": 9,
    "banned": 0,
    "deleted": 0,
    "byRole": { "CUSTOMER": 5, "SELLER": 3, "ADMIN": 1 }
  },
  "products": { "total": 20, "active": 20 },
  "orders": { "total": 5 }
}
```

`total` users includes soft-deleted accounts. `byRole` counts all non-deleted accounts, including banned accounts. Product activity is counted using the product's `isActive` flag. Order totals include all order statuses.

## User list and details

`GET /api/v1/admin/users` accepts these query parameters. Combine filters in the same request.

| Parameter | Accepted values | Default |
|---|---|---|
| `page` | Positive decimal integer, one-based | `1` |
| `limit` | Decimal integer from `1` to `100` | `20` |
| `search` | Up to 254 characters. Trims outer whitespace and matches a literal substring of username or email, case-insensitively. | No search |
| `role` | `CUSTOMER`, `SELLER`, `ADMIN` | All roles |
| `status` | `ACTIVE`, `BANNED`, `DELETED` | All statuses |
| `sortBy` | `createdAt`, `username`, `email` | `createdAt` |
| `sortOrder` | `asc`, `desc` | `desc` |

`ACTIVE` means `deletedAt` is null and `isBanned` is false. `BANNED` means `deletedAt` is null and `isBanned` is true. `DELETED` takes precedence whenever `deletedAt` has a value. Sorting uses `id` as the secondary field in the requested direction.

The following response illustrates `GET /api/v1/admin/users?page=1&limit=20&search=example&role=CUSTOMER&status=ACTIVE`.

```json
{
  "data": [
    {
      "id": "abe97b8c-4cd9-42be-9e50-97baed92d146",
      "username": "example_customer",
      "email": "example_customer@example.test",
      "role": "CUSTOMER",
      "isBanned": false,
      "deletedAt": null,
      "avatarUrl": null,
      "createdAt": "2026-11-26T10:00:00.000Z",
      "updatedAt": "2026-11-26T10:00:00.000Z"
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

`GET /api/v1/admin/users/:id` returns the user object shown in `data[0]` directly. Active, banned, and soft-deleted users are all available. `deletedAt` is a timestamp or null. `avatarUrl` is a string or null. A self-account avatar URL is scoped to the authenticated user's avatar and should not be used to render another user's image in the dashboard. The user object contains only the fields shown above.

Both paginated endpoints return `data` and `pagination`. `total` counts all matching records and `totalPages` is `ceil(total / limit)`. Zero matches gives zero pages. A page outside the matching range returns an empty `data` array and preserves the requested `page`.

## Role changes and bans

| Endpoint | Request body | Effect |
|---|---|---|
| `PATCH /api/v1/admin/users/:id/role` | `{ "role": "SELLER" }` with one of `CUSTOMER`, `SELLER`, or `ADMIN` | A role change revokes the user's existing sessions. |
| `PATCH /api/v1/admin/users/:id/ban` | `{ "isBanned": true, "reason": "Violation of marketplace policy" }` | A ban revokes existing sessions and consumes outstanding password-reset tokens. |
| `PATCH /api/v1/admin/users/:id/ban` | `{ "isBanned": false }` | Unbanning restores login eligibility. The user must log in again. |

`isBanned` must be a JSON boolean. The optional `reason` can be supplied for either ban state. It is trimmed and must be 1–500 characters of text without angle brackets or control characters. It appears in audit history. Use a moderation explanation free of credentials or sensitive personal information.

On success, the API returns the user object with its current role or ban state. Repeating the current role or ban state on an eligible target returns that object without a second audit event. Administrators cannot use these routes on their own accounts or on soft-deleted accounts. The last active administrator is also protected from account deletion. Role changes and bans preserve marketplace history and ownership.

The update and its audit event are committed together. On `401`, clear client authentication state and send the user to login. On `403`, show a permissions error and refresh the user's navigation state if needed. The cookie can remain in the browser after server-side revocation.

## Audit history

`GET /api/v1/admin/audit-logs` returns Module B events by `createdAt` descending, then `id` descending. The `page` and `limit` parameters use the same defaults and bounds as the user list.

| Optional parameter | Accepted values |
|---|---|
| `action` | `ADMIN_USER_ROLE_CHANGED`, `ADMIN_USER_BANNED`, `ADMIN_USER_UNBANNED`, `ADMIN_SETTING_UPDATED` |
| `actorId` | Administrator UUID |
| `entityType` | `USER` or `SITE_SETTING` |
| `entityId` | Exact identifier, 1–254 characters. Use the user UUID as returned by the API or the setting key. |
| `from`, `to` | Inclusive ISO 8601 bounds in calendar date (`2026-11-26`) or timestamp format (`2026-11-26T12:00:00.000Z`). Timestamps require `Z` or an offset such as `+02:00`. A date alone represents midnight UTC. `from` must be on or before `to`. |

URL-encode timestamp offsets. For a range covering a whole day, supply the date for `from` and the last millisecond of that day in the intended time zone for `to`.

```json
{
  "data": [
    {
      "id": "9f8c6f7d-228c-4de2-8b7b-fa6f992d508a",
      "actorId": "20c28e84-f091-42b5-86f8-79cf37038c6a",
      "actor": { "id": "20c28e84-f091-42b5-86f8-79cf37038c6a", "username": "admin" },
      "action": "ADMIN_USER_ROLE_CHANGED",
      "entityType": "USER",
      "entityId": "abe97b8c-4cd9-42be-9e50-97baed92d146",
      "details": { "previousRole": "CUSTOMER", "newRole": "SELLER" },
      "ipAddress": "127.0.0.1",
      "createdAt": "2026-11-26T12:00:00.000Z"
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

`actorId` and `actor` may both be null. Otherwise, `actor.username` is the current username. `ipAddress` is a string or null. For ban or unban events, `details` contains `previousIsBanned`, `newIsBanned`, and an optional `reason`. For setting updates, `details` contains `previousValue` and `newValue`. A legacy setting value that fails validation is represented as null in the audit metadata when replaced. Audit history is read-only.

## Administrative settings

`GET /api/v1/admin/settings` returns `{ "data": Setting[] }` ordered by key. `GET /api/v1/admin/settings/:key` and `PATCH /api/v1/admin/settings/:key` return one `Setting` object. Every setting includes `key`, `value`, `description` (string or null), `editable` (boolean), and `updatedAt`. The registration setting uses this shape.

```json
{
  "key": "registration.policy",
  "value": { "enabled": true },
  "description": "Controls whether new users can register",
  "editable": true,
  "updatedAt": "2026-11-26T12:00:00.000Z"
}
```

To update a setting, send `{"value":{...}}` with all fields for that key. The object replaces the previous value. The key and description are retained. Additional fields are rejected at both levels.

| Key | `value` | Behavior |
|---|---|---|
| `marketplace.branding` | `{ "name": "VulnMart", "tagline": "Your marketplace for everything" }` | Both strings require non-whitespace text. Name is at most 100 characters and tagline at most 250. Angle brackets and control characters are rejected. |
| `registration.policy` | `{ "enabled": false }` | A strict boolean. When false, `POST /api/v1/auth/register` returns `403` with `Registration is disabled`. Existing account, login, and password recovery flows remain available. |
| `commerce.currency` | `{ "code": "EGP", "symbol": "EGP" }` | Read-only. PATCH returns `409`. Use the code and symbol for display. |
| `maintenance.mode` | `{ "enabled": true }` | A strict boolean. It becomes visible immediately through the public endpoint. The reusable maintenance policy returns `503` when applied to a designated marketplace route. Modules C–E supply those routes later. Admin, account, recovery, and public settings stay available. |

A write with identical value and different JSON property order still returns the current setting without changing `updatedAt` or adding an audit event. Unsupported keys and missing rows return `404`.

## Public settings

`GET /api/v1/settings/public` accepts no body or documented parameters. It returns only the fields below. Use the returned branding as text, the registration flag to render signup availability, and the maintenance flag to show marketplace status. The server enforces registration independently of the UI.

```json
{
  "branding": { "name": "VulnMart", "tagline": "Your marketplace for everything" },
  "currency": { "code": "EGP", "symbol": "EGP" },
  "registration": { "enabled": true },
  "maintenance": { "enabled": false }
}
```

When settings rows are missing, the endpoint uses the defaults shown. A malformed stored policy reports registration disabled or maintenance enabled, matching enforcement. Responses use `Cache-Control: no-store`.

## Verification

The NestJS build, 55 unit tests, and the diagnostic smoke test passed. Six Module B end-to-end tests passed through a separate localhost Compose project with Nginx and PostgreSQL. Coverage includes all nine admin routes, origin and role checks, dashboard counts, safe user and actor results, session and reset-token invalidation, concurrent administrator changes, audit rollback, and settings enforcement.

Compose applied migrations and seeded the isolated database successfully. Fixture role and registration changes survived container recreation and reseeding, with identical cart, wallet, product, review, order, and order-item records before and after. The existing seed integrity and preservation scripts passed. A separate Mailpit check completed password recovery while registration was disabled and maintenance was enabled. Additional live checks confirmed that an expired session was rejected and an event with no actor returned null actor fields.

To reproduce the isolated setup, run the following from the repository root. It uses its own Compose project and volume.

```powershell
@'
services:
  db:
    ports: !override
      - "127.0.0.1:15433:5432"
  web:
    ports: !override
      - "127.0.0.1:13000:3000"
  api:
    environment:
      PUBLIC_APP_ORIGIN: http://127.0.0.1:13000
'@ | docker compose -p vulnmart-module-b-verify -f docker-compose.yml -f - up -d --build
```

Wait for `GET http://127.0.0.1:13000/api/` to return `200` before running the e2e command from `app/api`. Set both environment variables to target that verification stack.

```powershell
$env:MODULE_B_TEST_ORIGIN = 'http://127.0.0.1:13000'
$env:MODULE_B_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15433/vulnmart'
npm run test:e2e -- --runInBand
```

The suite temporarily changes settings and creates disposable users. It injects a temporary PostgreSQL trigger to verify rollback and removes the trigger afterward. Run it against a dedicated test database. With no Module B environment variables it runs the diagnostic smoke test and skips the live Module B checks.
