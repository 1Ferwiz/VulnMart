# Module C — Implementation Summary (Catalog)

Status: **implemented** on branch `feat/frontend-and-back-vuln-admin-and-catalog`. Covers
the React catalog UI (storefront, product detail + reviews, seller product management) and
the four Module-C lab vulnerabilities. Internal lab notes — not the controlled `VULNS.md`
manifest; do not publish outside the course.

- Related contracts: [Module C API](module-c-api.md) · [Threat controls](module-c-threat-controls.md)
- Phase-0 scenarios owned by Module C: **R1 & E1 → T01 (SQL injection)**, **R2 & E8 → T06 (XSS)**

---

## 1. What happened in this module

**Backend** — the catalog API (product browse/search/filter/sort/pagination, product
detail, categories, reviews, seller CRUD) was delivered securely. For the lab we introduced
the two **injection** scenarios (R1, E1) directly in the catalog query layer, each tagged
`// [VULN:…]` with a Phase-3 note. The two **XSS** scenarios (R2, E8) are client-side by
nature (T06): the API stores and returns bounded text, and the vulnerability is realised in
how the frontend renders it — exactly as the threat-controls note ("frontend integration
must render these values as text"). Backend unit suite passes (59 tests); `nest build`
clean.

**Frontend** — the storefront now runs on **real catalog data** (the dummy product array
from the Module-A storefront is gone):
- Home/shop: hero + live search, category chips, sort, product grid, pagination.
- Product detail: images/description, rating summary, and reviews with write/edit/delete
  for the signed-in customer.
- Seller console (`/seller/products`, SELLER only): product table + create/edit/archive.

Typed client in [lib/catalog.ts](../app/web/src/lib/catalog.ts); pages under
[features/catalog/](../app/web/src/features/catalog/) and
[features/seller/](../app/web/src/features/seller/). `npm run build` and `oxlint` pass.

---

## 2. Pages / screens you can visit

| Route | Auth | What it does |
|---|---|---|
| `/` | No | Storefront — search, category filter, sort, paginated product grid (live data). |
| `/products/:id` | No | Product detail + customer reviews; CUSTOMER sees a review form. |
| `/seller/products` | SELLER | Manage own products: list, create, edit, archive. |

Seed accounts: `seller1`–`seller3` (manage products), `customer1`–`customer5` (write
reviews), password `VulnMartDemo123!`. Products, categories and reviews come from the seed.

---

## 3. Dummy / placeholder data (to be replaced)

| Where | What's placeholder |
|---|---|
| Product thumbnails | No image pipeline yet (Module E), so cards/detail show a letter tile unless a product has an `imageUrl`. |
| "Add to cart" button (detail) | Disabled — cart/checkout is Module D. |

Everything else (products, categories, reviews, ratings, seller ownership) is real API data.
The earlier hard-coded `PRODUCTS` storefront array has been removed.

---

## 4. Where the vulnerabilities are (Module C: 4 of the 20 selected)

Backend injections (grep `\[VULN:` under `app/api/src`):

| ID | Scenario → threat | Location | Reachable via |
|---|---|---|---|
| **R1** | UNION SQL injection in public product search → T01 | branch at [products.service.ts:96](../app/api/src/modules/catalog/products.service.ts#L96); method at [:117](../app/api/src/modules/catalog/products.service.ts#L117) | `GET /api/v1/products?search=…` — the term is concatenated into raw SQL and raw rows are returned. |
| **E1** | Boolean-blind SQL injection in category filter → T01 | query at [products.service.ts:251](../app/api/src/modules/catalog/products.service.ts#L251); DTO at [catalog-query.dto.ts:24](../app/api/src/modules/catalog/dto/catalog-query.dto.ts#L24) | `GET /api/v1/products?categoryId=…` — UUID validation removed, value concatenated into the `WHERE`. |

Frontend XSS (grep `\[VULN:` under `app/web/src`):

| ID | Scenario → threat | Location | Reachable via |
|---|---|---|---|
| **R2** | Stored XSS in product reviews (and descriptions) → T06 | review body at [ProductDetailPage.tsx:148](../app/web/src/features/catalog/ProductDetailPage.tsx#L148); description at [:100](../app/web/src/features/catalog/ProductDetailPage.tsx#L100) | A review/description rendered with `dangerouslySetInnerHTML` executes stored markup for every viewer. |
| **E8** | Reflected XSS in search-result rendering → T06 | [ProductsPage.tsx:160](../app/web/src/features/catalog/ProductsPage.tsx#L160) | The "Results for …" heading injects the raw search term as HTML. |

### How each works (authorized lab)

- **R1 (UNION).** When `search` is present the request is handled by `vulnerableSearch()`,
  which builds one-line SQL with the term interpolated and returns the raw rows. Payload
  (fits the 254-char search bound):
  `%') UNION SELECT id,email,"passwordHash",'0',0,true,NULL,"createdAt","updatedAt",id,'x',id,username FROM "User"--`
  → user credentials appear as "products" in the grid. R1 and E1 are **independent query
  paths** (search vs. category filter), as the Phase-0 distinctness rule requires.
- **E1 (blind).** `categoryId` is concatenated with a text comparison, so
  `categoryId=x' OR (SELECT substr(passwordHash,1,1) FROM "User" WHERE username='admin')='$' --`
  toggles whether products return — one true/false answer per request.
- **R2 (stored).** Save a review body like `<img src=x onerror=alert(document.cookie)>`;
  it runs whenever anyone opens that product. This is the first link of the planned
  R2→R4 chain from the threat model.
- **E8 (reflected).** Search `<img src=x onerror=alert(1)>`; it executes as the results
  heading renders.

### Tests touched
The catalog e2e (`app/api/test/module-c.e2e-spec.ts`) encoded the secure behavior. One
assertion changed: `categoryId=invalid` is now **accepted** (E1 relaxes the UUID guard), so
it was removed from the 400-expected list and marked `[VULN:E1]`. `vulnerableSearch()` was
written feature-complete (ratings, `minRating`, sort, pagination) so **normal** search/filter
results stay identical to the secure path — the other e2e assertions should still pass.
E2e needs the live DB (Docker); run `npm run test:e2e` to confirm.

---

## 5. Next steps

1. Replace the placeholder thumbnails once Module E provides image upload/serving; wire the
   detail-page "Add to cart" to Module D (cart/checkout/wallet).
2. Add product-detail seller view, category management UI for admins (backend exists:
   `/admin/categories`), and admin review moderation (`DELETE /admin/reviews/:id`).
3. Add the four entries (R1, E1, R2, E8) to the controlled `VULNS.md` manifest and security
   tests under `tests/security/`.
4. Phase 3 remediation: restore parameterized ILIKE search (delete `vulnerableSearch`),
   restore `@IsUUID()` + bound `categoryId`, and render review/description/search text as
   React text nodes (drop every `dangerouslySetInnerHTML`).

---

## 6. Quick verification

```powershell
cd app/api; npx jest --runInBand      # 59 passed (unit)
npx nest build                        # clean
# npm run test:e2e                    # needs Docker/DB
cd ../web; npm run build ; npm run lint
# Full stack (Docker running): docker compose up -d --build  →  http://127.0.0.1:3000/
```
