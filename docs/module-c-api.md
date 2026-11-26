# Module C catalog API

Module C provides the storefront catalog, seller product management, categories, ratings, and reviews. The backend is ready for frontend integration and teammate review. The catalog UI and assigned educational scenarios are teammate work. All values and identifiers in the examples are illustrative.

## Routes and access

Use relative paths on the Docker-served origin, normally `http://127.0.0.1:3000`. The localhost Vite proxy can also forward relative `/api/...` requests to that origin. Sign in with `POST /api/v1/auth/login` for authenticated routes. Browsers manage the `vm_session` cookie. Use `credentials: 'same-origin'` and send POST and PATCH bodies as JSON. The browser sends the origin for write requests. Other HTTP clients must explicitly supply the configured `PUBLIC_APP_ORIGIN` or one of the two default localhost origins on port 3000. See the [Module A login contract](module-a-api.md#registration-and-sessions).

| Method | Path | Access | Success | During maintenance |
|---|---|---|---|---|
| GET | `/api/v1/products` | Public | 200, paginated public products | 503 |
| GET | `/api/v1/products/:id` | Public | 200, public product | 503 |
| GET | `/api/v1/categories` | Public | 200, `{ data: Category[] }` | 503 |
| GET | `/api/v1/categories/:id` | Public | 200, category | 503 |
| GET | `/api/v1/seller/products` | Seller's own products | 200, paginated seller products | 503 |
| GET | `/api/v1/seller/products/:id` | Owner seller | 200, seller product | 503 |
| POST | `/api/v1/seller/products` | Seller | 201, seller product | 503 |
| PATCH | `/api/v1/seller/products/:id` | Owner seller | 200, seller product | 503 |
| DELETE | `/api/v1/seller/products/:id` | Owner seller | 204, empty | 503 |
| POST | `/api/v1/admin/categories` | Admin | 201, category | Available |
| PATCH | `/api/v1/admin/categories/:id` | Admin | 200, category | Available |
| DELETE | `/api/v1/admin/categories/:id` | Admin | 204, empty | Available |
| GET | `/api/v1/products/:id/reviews` | Public | 200, paginated reviews and summary | 503 |
| POST | `/api/v1/products/:id/reviews` | Customer | 201, review | 503 |
| PATCH | `/api/v1/products/:id/reviews/me` | Author customer | 200, review | 503 |
| DELETE | `/api/v1/products/:id/reviews/me` | Author customer | 204, empty | 503 |
| DELETE | `/api/v1/admin/reviews/:id` | Admin | 204, empty | Available |

Every path ID is a UUID. On review routes under `/products/:id`, that ID identifies the product. On the moderation route it identifies the review. Successful responses with bodies are JSON, with timestamps as UTC ISO 8601 strings. List and filter DTOs reject unsupported query parameters. POST and PATCH reject extra body fields. Roles are exact. An administrator uses the public storefront and moderation routes, and seller operations require an active seller account.

### Errors and maintenance handling

| Status | Client handling |
|---|---|
| 400 | Invalid UUID, filter, sort, query, or write data, including an empty PATCH |
| 401 | Missing, expired or revoked session, or unavailable acting account. Clear client session state and prompt for sign-in. |
| 403 | Incorrect role or rejected origin. Keep display permissions tied to the server result. |
| 404 | Missing resource, unavailable public product, unowned seller product or review, or missing referenced category |
| 409 | Duplicate category name, category still referenced by products, or customer already reviewed the product |
| 500 | Unexpected server error. An administrative write rolls back if its required audit insert fails. |
| 503 | Maintenance is active. Show the maintenance state and retry when it clears. |

Nest error responses use `statusCode`, `message` (a string or array), and usually `error`. A maintenance response looks like this.

```json
{"statusCode":503,"message":"Marketplace maintenance is in progress","error":"Service Unavailable"}
```

Public catalog routes check maintenance before DTO validation. Protected catalog routes check the session, role, and write origin before maintenance. Unauthorized callers still receive 401 or 403. Account routes, Module B administration, public settings, and Module C admin writes remain available. The admin category write endpoints still require a known category ID for edits and deletion. Category browsing is unavailable during maintenance, and this API includes no separate admin category list.

## Products

Public product routes include only active products owned by current, unbanned, non-deleted sellers. Out-of-stock products remain visible by default. Public detail returns 404 for an unavailable product. The same visibility policy applies to public review pages and category product counts.

### Product list query

| Query | Public list | Seller list | Default |
|---|---|---|---|
| `page` | Decimal integer 1 through 9007199254740991 | Same | 1 |
| `limit` | Decimal integer 1 through 100 | Same | 20 |
| `search` | Up to 254 characters without control characters. Literal, case-insensitive substring of name or description after trimming. | Same | No filter |
| `categoryId` | Category UUID | Same | All categories |
| `sellerId` | Seller UUID | Scoped automatically to the session's seller | All eligible sellers |
| `minPrice`, `maxPrice` | Inclusive nonnegative decimal filters, up to 32 characters each. Use ordinary decimal notation. Reversed bounds return 400. | — | No filter |
| `minRating` | Decimal from 1 through 5, up to 32 characters. Excludes unrated products. | — | No filter |
| `inStock` | `true` means stock greater than zero. `false` means stock zero. | Same | Both |
| `status` | — | `ACTIVE` or `INACTIVE` | Both |
| `sortBy` | `createdAt`, `name`, `price`, `rating` | Those fields plus `updatedAt` and `stock` | `createdAt` |
| `sortOrder` | `asc` or `desc` | Same | `desc` |

Filters combine with AND. Search matches either name or description within that filter. A valid but nonexistent category or seller ID yields an empty page. Sorting uses a product UUID tie-breaker in the same direction. Rating ordering places unrated products last in either direction. Price sorts numerically. Filtering and sorting apply before pagination. The page envelope contains `page`, `limit`, `total` matching items, and `totalPages`. A page beyond the end has empty `data`. A match count of zero means zero pages.

The public product list uses this shape. Public detail returns the same object directly.

```json
{
  "data": [{
    "id":"70000000-0000-4000-8000-000000000031",
    "name":"Wireless Headphones",
    "description":"Bluetooth headphones with noise cancellation",
    "price":"1500.00",
    "stock":10,
    "isActive":true,
    "imageUrl":null,
    "category":{"id":"a2582225-af9a-435a-b47b-0ffc7f400077","name":"Electronics"},
    "seller":{"id":"8f282a76-3545-4c47-8f70-e500fb0dc001","username":"seller1"},
    "averageRating":4.5,
    "reviewCount":2,
    "createdAt":"2026-11-26T10:00:00.000Z",
    "updatedAt":"2026-11-26T10:00:00.000Z"
  }],
  "pagination":{"page":1,"limit":20,"total":1,"totalPages":1}
}
```

A seller product includes the top-level `sellerId` and `categoryId`, with the same `category` summary and no nested seller field. The seller list wraps these objects in the same page envelope. Seller detail, create, and update return the object directly.

```json
{
  "id":"70000000-0000-4000-8000-000000000031",
  "name":"Wireless Headphones",
  "description":"Bluetooth headphones with noise cancellation",
  "price":"1500.00",
  "stock":10,
  "isActive":false,
  "imageUrl":null,
  "sellerId":"8f282a76-3545-4c47-8f70-e500fb0dc001",
  "categoryId":"a2582225-af9a-435a-b47b-0ffc7f400077",
  "category":{"id":"a2582225-af9a-435a-b47b-0ffc7f400077","name":"Electronics"},
  "averageRating":null,
  "reviewCount":0,
  "createdAt":"2026-11-26T10:00:00.000Z",
  "updatedAt":"2026-11-26T10:00:00.000Z"
}
```

### Seller writes

| Field | Validation | Required on create |
|---|---|---|
| `name` | String trimmed to 1–150 characters | Yes |
| `description` | String trimmed to 1–5,000 characters | Yes |
| `price` | Positive JSON string in decimal notation, at most ten integer digits and two fractional digits. Maximum `9999999999.99`. No sign, exponents or padded leading zeroes. Responses always have two decimal digits. | Yes |
| `stock` | JSON integer from 0 to 2147483647. An update sets the absolute quantity. | No, defaults to 0 |
| `categoryId` | UUID of an existing category | Yes |
| `imageUrl` | Nullable local reference described below | No, defaults to null |
| `isActive` | JSON boolean | No, defaults to true |

Names reject control characters. Descriptions allow plain-text tabs and line breaks and reject other control characters. The seller's identity comes from the session. Ownership, IDs, timestamps, relation objects, and rating fields are server-controlled. PATCH accepts at least one of the listed fields and keeps omitted fields at their stored values. Only `imageUrl` accepts null.

```json
{
  "name":"Wireless Headphones",
  "description":"Bluetooth headphones with noise cancellation",
  "price":"1500.00",
  "stock":10,
  "categoryId":"a2582225-af9a-435a-b47b-0ffc7f400077",
  "imageUrl":"/assets/catalog/headphones.webp",
  "isActive":true
}
```

Use `{"isActive":true}` to reactivate a listing. DELETE sets `isActive=false` and returns an empty 204, including on repeat deletion of an owned inactive product. Stock zero is separate from deactivation. The product ID, reviews, cart references, order links, and existing order price and name snapshots are preserved. Missing and unowned products both return 404 on the seller API.

Image references allow only `/assets/...` and `/api/v1/files/...` paths of up to 2,048 characters. Each segment starts with an ASCII letter, digit, underscore, or hyphen and may then contain those characters or periods. Empty segments, dot segments, URL encoding, queries, fragments, and remote or executable schemes are rejected. The server stores references and performs no image lookup or fetch. Use a placeholder for null or unresolved references. Uploads, storage, and serving actual catalog images are Module E work.

## Categories

`GET /categories` lists all categories by database name order ascending, then UUID ascending. It includes categories with no public products. `GET /categories/:id` returns an individual category using the same shape. Use the product list with `categoryId` to retrieve listings in a category. In this section, paths are relative to `/api/v1`.

```json
{
  "data": [{
    "id":"a2582225-af9a-435a-b47b-0ffc7f400077",
    "name":"Electronics",
    "description":"Electronic devices and accessories",
    "productCount":8,
    "createdAt":"2026-11-26T10:00:00.000Z",
    "updatedAt":"2026-11-26T10:00:00.000Z"
  }]
}
```

Admin create and update return one category object directly. `productCount` counts publicly visible products, including visible out-of-stock products. POST requires a trimmed, nonempty name of up to 100 characters. The optional description is a trimmed string of up to 1,000 characters or null. Names reject control characters and descriptions allow plain-text tabs and line breaks. PATCH accepts one or both fields and can clear the description with null. It preserves omitted values. Case-insensitive duplicate names return 409. A repeated identical PATCH does not create another audit event. Use this body for creation or a full edit.

```json
{"name":"Computer Accessories","description":"Keyboards and mice"}
```

DELETE returns 204 for an existing category with no product references. Any reference, including an inactive product, returns 409. Referenced products stay in place. A missing category returns 404.

## Reviews and ratings

Only active customers can create or edit a review for a public product, including out-of-stock products. No purchase is required. There is one review per customer per product. Use `/me` to update or delete the session owner's review. Author deletion can remove their review even when the product has become unavailable. Admin moderation uses the review ID and can remove reviews on unavailable products. Deletions return 204 and leave the product and other reviews intact.

The create body requires a JSON integer `rating` from 1 to 5 and a plain-text `body` trimmed to 1–2,000 characters. Tabs and line breaks are supported. PATCH accepts one or both fields and requires at least one. An identical edit keeps the existing timestamp. The author and product are taken from the session and path. Create and edit return the review object directly.

```json
{"rating":5,"body":"Excellent product and good quality."}
```

The public list takes the product UUID, `page` and `limit` with the product pagination defaults, optional `rating` (an integer 1–5 in the URL), `sortBy=createdAt|rating` (default `createdAt`), and `sortOrder=asc|desc` (default `desc`). UUID breaks ties in the requested direction. The aggregation summary covers all reviews for the product. Pagination counts only reviews matching the filter.

```json
{
  "data":[{
    "id":"bfa15be4-d00d-45c2-86b1-b80febbf4077",
    "productId":"70000000-0000-4000-8000-000000000031",
    "rating":5,
    "body":"Excellent product and good quality.",
    "author":{"id":"8f282a76-3545-4c47-8f70-e500fb0dc002","username":"customer1"},
    "createdAt":"2026-11-26T10:00:00.000Z",
    "updatedAt":"2026-11-26T10:00:00.000Z"
  }],
  "pagination":{"page":1,"limit":20,"total":1,"totalPages":1},
  "summary":{"averageRating":4.5,"reviewCount":2,"distribution":{"1":0,"2":0,"3":0,"4":1,"5":1}}
}
```

The example list uses `rating=5`. A product with zero reviews has a null average, zero count, and zeroes for every distribution bucket. Average ratings are JSON numbers rounded to two decimal places for display. Ratings are computed from current reviews and naturally change after edits and deletions. Filtering and sorting use the database aggregate before rounding. Banned, soft-deleted, and role-changed authors' existing reviews still contribute. A deleted author appears as `{"id":null,"username":"Deleted account"}`. Active authors have a stable public ID and username. The UI can compare the public author ID with the signed-in account to show controls for a loaded review. A personal review outside the currently loaded page may require pagination to find it. The server enforces ownership separately.

Render product, category, and review text and public usernames as text nodes using React's standard escaping. Keep prices as strings for transport and exact monetary operations. Currency display comes from `GET /api/v1/settings/public`. Availability and price checks at checkout, stock deductions, and purchase-based eligibility belong to Module D. Media upload and storage belong to Module E.

## Administrative audit

Category create, effective update, and delete, plus review moderation, write an event in the same transaction as the change. The existing admin audit endpoint supports entity types `CATEGORY` and `REVIEW` and actions `ADMIN_CATEGORY_CREATED`, `ADMIN_CATEGORY_UPDATED`, `ADMIN_CATEGORY_DELETED`, and `ADMIN_REVIEW_DELETED`. Category creation and deletion record name and description, updates record the previous and new values, and moderation records product ID, author ID, and rating. See the [administrative audit contract](module-b-api.md#audit-history).

## Verification

| Check | Result |
|---|---|
| NestJS build | Passed |
| Unit tests | 7 suites, 59 tests passed in 2.324 seconds |
| Combined end-to-end tests | 3 suites, 15 tests passed in 5.534 seconds. This includes eight Module C tests, six Module B regressions, and the database diagnostic. |
| Isolated Compose startup | Migrations and seeding completed successfully. Fresh fixture counts matched all nine users, five categories, 20 products, and 15 reviews. |
| Normal Compose startup | The diagnostic, public settings, categories, and product list returned 200 on port 3000. PostgreSQL reported 18 application tables, five applied migrations, and 14 custom checks. |

The recorded Jest runs had zero failures or skips. The normal development volume contained 13 existing accounts at smoke-test time. The isolated seed integrity and preservation scripts passed. A separate restart and seed check confirmed that deactivation, product edits, category renames and deletion, review deletion, and Module B role and settings changes persisted. Cart references, wallets, and order snapshots matched their pre-restart state. The seed uses the retained fixed product IDs as the initialization signal. Manual removal of those IDs falls outside the logical product lifecycle used by the API.

The isolated Mailpit check also completed password recovery while public catalog routes returned 503.

The catalog and Module B regression suites use separate PostgreSQL volumes. From the repository root, start the catalog stack on its loopback-only verification ports.

```powershell
$catalogComposeOverride = @'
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
'@
$catalogComposeOverride | docker compose -p vulnmart-module-c-verify -f docker-compose.yml -f - up -d --build
docker compose -p vulnmart-module-c-verify ps -a
Invoke-RestMethod http://127.0.0.1:13000/api/
```

For the combined e2e run, start a second project with the same override pattern using project `vulnmart-module-c-regression`, API origin `http://127.0.0.1:13001`, and database port `15434`. Wait for both diagnostic endpoints to return 200. Use a dedicated synthetic database for each suite, since the suites create fixtures and temporarily change settings and triggers.

From `app/api` run the verification commands.

```powershell
npm run build
npm test -- --runInBand
$env:MODULE_C_TEST_ORIGIN = 'http://127.0.0.1:13000'
$env:MODULE_C_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15433/vulnmart'
$env:MODULE_B_TEST_ORIGIN = 'http://127.0.0.1:13001'
$env:MODULE_B_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15434/vulnmart'
npm run test:e2e -- --runInBand
```

Each live suite requires both of its environment variables. The diagnostic smoke test also runs when those variables are absent.

From the repository root, the existing fixture checks can run against the isolated project after restoring the synthetic baseline.

```powershell
$catalogComposeOverride | docker compose -p vulnmart-module-c-verify -f docker-compose.yml -f - run --rm -T migrate npx ts-node --project /app/tsconfig.json /app/db/verify-seed.ts
$catalogComposeOverride | docker compose -p vulnmart-module-c-verify -f docker-compose.yml -f - run --rm -T migrate npx ts-node --project /app/tsconfig.json /app/db/verify-preservation.ts
```
