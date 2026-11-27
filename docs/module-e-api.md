# Module E files API

Use relative URLs from the Docker-served origin at `http://127.0.0.1:3000`. All paths below are relative to `/api/v1/files`. Protected operations use the `vm_session` cookie from [Module A login](module-a-api.md#registration-and-sessions). POST and DELETE requests require a trusted `Origin` header. Browsers send it automatically. Use `credentials: 'same-origin'` and let the browser set the multipart boundary when sending `FormData`.

| Method and path | Access | Input | Success |
|---|---|---|---|
| `POST /` | Active account | Multipart `file` and optional `isPublic` string `true` or `false` | `201` file metadata |
| `GET /` | Active account | Optional `page` and `limit` | `200` paginated list of the caller’s files |
| `GET /:id` | Active owner, or anyone for an eligible public raster image | File UUID | `200` file bytes |
| `DELETE /:id` | Active owner | File UUID | `204` |
| `POST /import` | Active seller | Multipart with one XML `file` | `201` with `{ "imported": 2 }` for a two-row batch |
| `GET /export` | Active seller | No body | `200` CSV attachment |
| `POST /fetch` | Active account | JSON with `url` and optional boolean `isPublic` | `201` file metadata |

All seven routes apply maintenance mode and return `503` during maintenance after applicable auth, role, and origin guards. An active account is unbanned and has no deletion timestamp. Requests needing a session return `401` when it is missing, invalid, or expired. Role and origin denials return `403`. Invalid values, missing required fields, and malformed UUIDs return `400`. Multipart uploads accept exactly one file using the field name `file`.

## Upload, list, download, and delete

File metadata has the following shape. `sizeBytes` is a decimal string for the stored bytes. Dates use ISO 8601 UTC.

```json
{
  "id": "a32391cf-899c-4684-86dc-427f7d118f56",
  "originalName": "photo.png",
  "mimeType": "image/webp",
  "sizeBytes": "4520",
  "isPublic": true,
  "createdAt": "2026-11-27T09:00:00.000Z",
  "url": "/api/v1/files/a32391cf-899c-4684-86dc-427f7d118f56"
}
```

- The upload cap is 5 MiB. Nginx permits 6 MiB at the upload path to accommodate multipart overhead. Oversized uploads return `413`.
- JPEG, PNG, and WebP are recognized by their signatures and decoded using Sharp with an input cap of 4096 × 4096 pixels. The server stores a normalized WebP sized within 2048 × 2048, strips metadata, and uses the first frame for animated inputs. Malformed images return `400`.
- PDF uploads require a parseable document with at least one page and a classic cross-reference table. Encrypted PDFs, compressed PDF object or cross-reference streams, and recognized active features such as actions, embedded files, and forms are unsupported. Malformed or unsupported PDFs return `400`. The PDF check is format and feature validation.
- TXT and CSV require their respective extensions and valid UTF-8 text. Markup, binary control characters, and script headers are rejected. CSV also requires valid quoting. Unsupported file types return `415`.
- Visibility defaults to private. Setting `isPublic` on a document returns `400`. The filename is sanitized for metadata and attachment headers. It is independent of the storage key.
- The list returns `{ data, pagination: { page, limit, total, totalPages } }` ordered newest first. The default page is 1 and the default limit is 20. The allowed limit is 1–100. Unknown query keys are rejected.
- File access checks ownership from the session. Anonymous reads apply only to public raster images with an active owner. Missing and private out-of-scope downloads return `404`. Successful downloads send `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Raster images are served inline and documents as attachments.
- Sellers can use the URL returned for a public image as `imageUrl` on the existing [catalog product write API](module-c-api.md). Deletion leaves any stored catalog reference in place. The UI should use a placeholder on `404` until the seller replaces the reference.

## XML import and CSV export

The UTF-8 XML document can contain 1–100 products and occupy up to 1 MiB. Submit one file part and no extra fields. The root is `products`. A `product` contains exactly one of each displayed field, with no attributes or nested elements within fields. The parser rejects DTDs and processing instructions. Standard XML character references are supported.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<products>
  <product>
    <name>Desk lamp</name>
    <description>Synthetic catalog fixture</description>
    <price>120.00</price>
    <stock>8</stock>
    <categoryId>a32391cf-899c-4684-86dc-427f7d118f56</categoryId>
  </product>
</products>
```

Names contain 1–150 characters and descriptions 1–5000 after trimming. Both fields accept plain text and reject markup. Price must be greater than zero, with up to 10 integer and two decimal digits. Stock is an integer from 0 through 2147483647. The category must be an existing UUID. Invalid structure or values return `400`, missing categories return `404`, and oversized documents return `413`. Ownership comes from the seller’s session. The entire batch commits together. Imported products start active with no image.

Export returns UTF-8 CSV as `products.csv` containing the caller’s own active and inactive products. The columns are `id,name,description,price,stock,categoryId`. Prices have two decimal places. Fields are quoted and quotes are escaped. Formula-like cells receive a leading apostrophe for spreadsheet use. The XML import contract has no `id` field, and CSV export is a separate format.

## Restricted remote fetching

The optional `FILE_FETCH_ALLOWED_URLS` environment value contains a comma-separated list of exact HTTP(S) URLs. Compose forwards the setting to the API. The default empty list disables remote fetching. Only default protocol ports are supported. URLs with credentials or fragments return `400`. Input URLs are limited to 2048 characters.

Unapproved URLs and destinations outside permitted public IP ranges return `403`. The server pins the connection to a validated DNS answer and sends no caller-supplied headers or credentials. A single five-second deadline covers resolution and download. Redirects, encoded responses, upstream errors, and unsuccessful upstream statuses return `502`. Timeouts return `504`. The maximum response is 5 MiB and overflow returns `413`. The server derives the filename from the URL path and validates content and visibility with the direct-upload rules. Prefer a URL ending in `.txt` or `.csv` when fetching either text format.

## Storage and operations

`StoredFile` records metadata in PostgreSQL. File bytes are stored outside the web root on the API-only Compose volume `file_data` at `/var/lib/vulnmart/files`. Local NestJS runs default to `tmp/stored-files` relative to the working directory. The Module E feature adds no migrations. The schema still defines 18 application tables, five migrations, and 14 custom checks.

Uploads stage bytes on the same filesystem, move them under a generated opaque key, and create metadata after bytes are ready. An unsuccessful write attempts cleanup. Deletion commits metadata removal before unlinking the bytes. PostgreSQL and the filesystem do not share a transaction. A process crash, ambiguous database result, direct database deletion, or unlink failure can leave unreferenced bytes that require manual reconciliation. Preserve the PostgreSQL and file volumes together when retaining or restoring a lab.

## Verification

The supplied independent run at integrated commit `ab6d26c` passed the backend build and frontend Docker build, 62/62 unit tests across eight suites in 22.736 seconds, and 23/23 end-to-end tests across four suites in 31.616 seconds. All 85 tests passed without skips. Each of the three isolated stacks reported nine users. Manual frontend verification was deferred.

Before Module E implementation, a separate local baseline run reproduced the build, 62/62 unit tests across eight suites in 6.738 seconds, and 23/23 end-to-end tests across four suites in 21.238 seconds. All three diagnostics reported nine users.

### Module E implementation verification

The NestJS build and scoped ESLint passed. All 66 unit tests passed across nine suites in 23.554 seconds. The new unit suite uses synthetic responses to check URL matching, destination validation, connection pinning, redirects, and response limits.

All 28 end-to-end tests passed across five suites. The Module E suite passed 5/5 in 5.590 seconds. The unchanged Module B–D regressions and database diagnostic passed 23/23 in 20.973 seconds. Across both test levels, **94/94** tests passed without failures or skips. The running API mapped 57 routes including the diagnostic.

`db/verify-seed.ts` passed all fixture integrity checks. `db/verify-preservation.ts` passed all four checks and restored the original values. All four isolated projects started with healthy PostgreSQL, exit code 0 for migration and seed, and nine users per diagnostic. All four were stopped with their database and file volumes retained.

Normal Compose rebuilt the API and web images. PostgreSQL and Mailpit were healthy, the migration and seed container exited 0, and the Nginx configuration check passed. The existing database retained 14 users and 20 products. The earlier supplied checkpoint recorded 13 users. Public settings returned VulnMart branding, EGP, enabled registration, and disabled maintenance. Anonymous file listing returned `401`.

### Module E independent verification

The independent run used `feature/backend-files` at `3c591e15a385cac2aecb1a314f7797055fca9c98`, based on `main` at `ab6d26c`.

| Check | Independent result |
|---|---|
| Install, generation, and build | `npm ci` completed, Prisma Client 6.19.3 regenerated, and the NestJS build passed. |
| Unit tests | 66/66 across nine suites in 2.712 seconds. |
| End-to-end tests | 28/28 across five suites in 15.643 seconds. Module B 6/6, Module C 8/8, Module D 8/8, Module E 5/5, database diagnostic 1/1. |
| Automated total | 94/94 passed with no failures or skips. |
| Isolated Compose | All four environments started. Each had healthy PostgreSQL and Mailpit, an API diagnostic with nine synthetic users, and a migration container that exited 0. All four were stopped with their volumes retained. |
| Seed and file cleanup | Seed integrity passed. The seed preservation check retained all four modified values and restored the originals. The Module E storage directory existed and was empty after automated cleanup. |
| Normal Compose | Rebuilt successfully and retained the existing PostgreSQL container and database. The `file_data` volume was present, Nginx validation passed, and migration and seed completed successfully. All five existing migrations were applied with none pending. The diagnostic returned 14 users and the public catalog returned 20 products. |
| Working tree | Prisma generation and testing left no tracked changes. The private assignment PDF remained untracked. |

The installation reported 23 dependency audit findings, with 19 moderate and four high, for separate assessment. Module E frontend integration and assigned educational scenario assessments remain pending. Manual frontend verification is deferred until all modules are integrated.

### Remote-fetch and file persistence evidence

- **Mocked transport, independently rerun.** `remote-fetch.service.spec.ts` substitutes DNS and HTTP transport. It checks exact URL matching, use of the approved address, rejection when lookup includes a private address, redirect and encoding rejection, and response limits.
- **Live rejection, independently rerun.** `module-e.e2e-spec.ts` exercises the real HTTP API and gets `403` for an unapproved URL, `400` for an invalid URL, and `503` for fetch during maintenance.
- **Successful live fetch, Codex implementation-time check.** The temporary `vulnmart-e-verify` Compose project allowlisted only `http://files.example.test/fixture.txt`. The API container mapped the hostname locally to the fixture container at `11.254.254.2` on their shared internal Docker bridge. That IPv4 address is outside the service's blocked ranges, so the normal resolver result passed destination validation and the HTTP client pinned the connection to it. The internal bridge routed the request to the synthetic fixture without using the public internet. A read-only inspection of the stopped containers and network corroborated the allowlist, hostname mapping, fixed address, and internal bridge.
- **Container recreation, Codex implementation-time check.** The manual check required `POST /fetch` to return `201` and captured a private 43-byte `text/plain` file. After forced container recreation and completion of the migration and seed job, the same file had identical owner-visible metadata and bytes. Anonymous download returned `404` before and after recreation. Owner deletion returned `204` and subsequent download returned `404`. The file storage directory was empty after the implementation-time test cleanup. Both manual checks were performed during implementation.

The implementation-time command output recorded the following results.

```text
Fetched isolated fixture. id=cdc563d3-6082-4e70-8a88-add0cbaa7e60 bytes=43 type=text/plain
Recreation preserved matching metadata and bytes. Deletion returned 204 then 404.
```

### Reproduce the live suite

Start a separate Compose project with its own PostgreSQL and file volumes. The [Module D verification helper](module-d-api.md#reproduce-the-automated-checks) can start a fourth project using unique ports.

```powershell
Start-TransactionVerificationStack vulnmart-files-verify 13173 15573
Set-Location app/api
$env:MODULE_E_TEST_ORIGIN = 'http://127.0.0.1:13173'
$env:MODULE_E_TEST_DATABASE_URL = 'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:15573/vulnmart'
npm.cmd run test:e2e -- --runInBand module-e.e2e-spec.ts
```

Wait for `/api/` to report nine synthetic users before running the suite. Keep each module's live regression suite on its own isolated database. Stop the project after verification and retain both volumes.
