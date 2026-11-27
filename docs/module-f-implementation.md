# Module F — Implementation Summary (API)

Status: **implemented** on branch `feat/frontend-and-back-vuln-files-and-rest-api`. Covers
the Swagger/OpenAPI documentation surface and the one Module-F lab vulnerability. Internal
lab notes — not the controlled `VULNS.md` manifest.

- Related contract: [Module F API](module-f-api.md)
- Phase-0 scenario owned by Module F: **E31 → T02**

---

## 1. What happened in this module

**Backend** — Module F is the versioned REST surface: all `/api/v1` endpoints are documented
with Swagger (served at **`/api/docs`**, raw JSON at `/api/docs-json`), and a deprecated
legacy `/api/v0/admin/users` endpoint exists. For the lab we re-introduced **E31** on the
legacy controller. Backend unit suite passes (66 tests); `nest build` clean.

**Frontend** — Module F has no dedicated screens; the API documentation is linked from the
site footer ("API docs" → `/api/docs`). The front end integrates the `/api/v1` endpoints
across Modules A–E.

---

## 2. Pages / screens you can visit

| Route | What it does |
|---|---|
| `/api/docs` | Swagger UI for the whole `/api/v1` surface (plus the legacy v0 endpoint). |

---

## 3. Dummy / placeholder data

None.

---

## 4. Where the vulnerability is (Module F: 1 of the 20 selected)

| ID | Scenario → threat | Location | Reachable via |
|---|---|---|---|
| **E31** | Legacy `/api/v0` missing authorization check → T02 | [legacy-admin-users.controller.ts](../app/api/src/modules/admin/legacy-admin-users.controller.ts) | `GET /api/v0/admin/users` with no authentication at all. |

**Root cause.** The v1 user list is guarded by `SessionAuthGuard + RolesGuard +
@Roles([ADMIN])`. Its deprecated v0 twin was left with **no guards at all**, so the legacy
endpoint returns the full user directory (usernames, emails, roles, ban/deletion state) to
**anonymous** callers. This is a distinct root cause from **R7** (which is a v1 handler-level
`@Roles` override that still requires an authenticated session): E31 is a whole legacy
controller missing both authentication and authorization.

**Reproduce (authorized lab):** `GET http://127.0.0.1:3000/api/v0/admin/users` with no
cookie → `200` and the full user list (verified live). The OpenAPI contract still documents
the endpoint as admin-only, which makes the gap between documentation and behavior part of
the finding.

### Tests touched
Module F e2e (`app/api/test/module-f.e2e-spec.ts`): the "requires a valid administrator
session" test now asserts anonymous/invalid/non-admin callers all receive `200` (marked
`[VULN:E31]`); the query-validation and maintenance tests are unchanged (DTO validation is
independent of the missing guards).

---

## 5. Next steps

1. If more legacy v0 endpoints are added, apply the same guard review.
2. Add E31 to the controlled `VULNS.md` manifest and a security test asserting `401/403` for
   non-admin callers on the v0 route.
3. Phase 3 remediation: restore `@Roles([Role.ADMIN])` and
   `@UseGuards(SessionAuthGuard, RolesGuard)` on `LegacyAdminUsersController`.

---

## 6. Quick verification

```powershell
cd app/api; npx jest --runInBand        # 66 unit tests
npx nest build                          # clean
# Full stack up, then (no auth):
#   curl http://127.0.0.1:3000/api/v0/admin/users   →  full user list
# Swagger UI:  http://127.0.0.1:3000/api/docs
```
