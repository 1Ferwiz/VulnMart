# VulnMart — Sealed Vulnerability Manifest

Authorized, local-only teaching lab. All 20 vulnerabilities below are **intentional** and
tagged in source with `// [VULN:<id>]`. Each tag's comment also states the Phase 3 fix.
Categories: T01 injection · T02 access control · T03 business logic · T04 sessions ·
T05 IDOR · T06 XSS · T07 CSRF · T08 files · T09 auth/enumeration · T10 server-side ·
T11 data exposure · T12 redirect. API base `/api/v1` (legacy `/api/v0`).

Difficulty: I = introductory, M = intermediate, A = advanced.

| ID | Type | Category | Diff. | File (tag) | Endpoint · parameter · role | Intended exploitation path | Expected impact | Phase 0 threat |
|----|------|----------|:----:|------------|------------------------------|----------------------------|-----------------|:--------------:|
| R1 | UNION SQL injection | Injection (T01) | M | `catalog/products.service.ts` (`vulnerableSearch`) | `GET /products?search=` · anon | Append `UNION SELECT` to dump `"User"` | Credential/email + hash disclosure | T01 |
| E1 | Boolean-blind SQLi | Injection (T01) | A | `catalog/products.service.ts` (`list`), `dto/catalog-query.dto.ts` | `GET /products?categoryId=` · anon | `categoryId=x' OR '1'='1` true/false oracle | Data exfiltration bit-by-bit | T01 |
| R2 | Stored XSS | XSS (T06) | M | `web ProductDetailPage.tsx` | product description/review · seller/customer | Store markup rendered via `dangerouslySetInnerHTML` | Script runs in every viewer's browser | T06 |
| E8 | Reflected XSS | XSS (T06) | I | `web ProductsPage.tsx` | `/?search=` · anon | Search term reflected as raw HTML | Script runs in victim's browser | T06 |
| R3 | IDOR order/invoice | IDOR (T05) | I | `transactions/orders.service.ts` (`get`) | `GET /orders/:id`, `/orders/:id/invoice` · customer | Request another customer's order id | Read others' orders + invoice CSV | T05 |
| R4 | CSRF profile update | CSRF (T07) | M | `auth/account.controller.ts` (PATCH) | `PATCH /auth/me` · customer | Cross-site forged state change, foreign Origin accepted | Account takeover of profile fields | T07 |
| R5 | Unrestricted upload | Files (T08) | M | `files/file-validation.ts`, `files.service.ts`, `files.controller.ts` | `POST /files` · customer | Upload public SVG/HTML with script, served inline | Stored XSS via upload | T08 |
| R6 | Cookie flags + session survives logout | Sessions (T04) | M | `auth/auth-http.ts`, `auth/auth.controller.ts` (logout) | login `Set-Cookie`, `POST /auth/logout` · customer | Non-HttpOnly cookie; logout does not revoke | Session theft + persistence | T04 |
| R7 | Broken function-level authz | Access control (T02) | I | `admin/admin.controller.ts` (`@Roles` override) | `GET /admin/users`, `/admin/users/:id` · any logged-in | Customer calls admin-only handler | Full user directory read | T02 |
| R8 | Sensitive data exposure | Data exposure (T11) | I | `auth/services/session.service.ts` | `GET /auth/me` · customer | Over-selected user row returned | `passwordHash`/timestamps leak | T11 |
| E11 | Open redirect | Redirect (T12) | I | `auth/auth.controller.ts` (`returnTo`) | `POST /auth/login` · anon | Absolute `returnTo` echoed, client follows | Phishing hand-off | T12 |
| E16 | Username enumeration | Auth (T09) | I | `auth/auth.service.ts` | `POST /auth/login` · anon | Distinct messages for unknown vs wrong-password | Account enumeration | T09 |
| E20 | Host-header reset poisoning | Auth (T09) | M | `auth/services/password-reset.service.ts`, `password-reset.controller.ts` | `POST /auth/forgot-password` · anon | Spoof `Host`; reset link points at attacker | Account takeover via reset token | T09 |
| E29 | Mass assignment of role | Access control (T02) | M | `auth/dto/profile.dto.ts`, `auth/services/profile.service.ts` | `PATCH /auth/me` · customer | `{"role":"ADMIN"}` self-promotion | Privilege escalation to admin | T02 |
| E31 | Legacy v0 missing authz | Access control (T02) | I | `admin/legacy-admin-users.controller.ts` | `GET /api/v0/admin/users` · anon | No guards on deprecated twin | Unauthenticated user dump | T02 |
| E32 | Path traversal download | Files (T08) | M | `files/file-storage.service.ts` (`readUnsafe`), `files.controller.ts` | `GET /files/:id?path=` · anon | `?path=../../../../etc/passwd` | Arbitrary server file read | T08 |
| E36 | SSRF remote fetch | Server-side (T10) | A | `files/remote-fetch.service.ts` | `POST /files/fetch` · customer | Fetch internal URL (allowlist/range checks removed) | Reach internal services / metadata | T10 |
| E37 | XXE XML import | Server-side (T10) | A | `files/import-export.service.ts` | `POST /files/import` · seller | External SYSTEM entity resolved before parse | Local file disclosure | T10 |
| E42 | Coupon redemption race | Business logic (T03) | A | `transactions/checkout.service.ts` (`lockCoupon`) | `POST /checkout` · customer | Concurrent checkouts, no `FOR UPDATE` | Single-use coupon reused | T03 |
| E43 | Negative-amount transfer | Business logic (T03) | M | `transactions/wallet.service.ts`, `dto/transaction.dto.ts` | `POST /wallet/transfer` · customer | Negative amount reverses direction | Attacker drains victim wallet | T03 |

Documented attack chain: **R2 → R6** — stored XSS reads the non-HttpOnly session cookie that
survives logout, giving durable session hijack.
