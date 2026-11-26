# Module B — Implementation Summary (Administration)

Status: **implemented** on branch `feat/frontend-and-back-vuln-admin-and-catalog`. Covers
the React admin UI and the Module-B lab vulnerability on top of the teammate's backend.
Internal lab notes — not the controlled `VULNS.md` manifest; do not publish outside the
course.

- Related contracts: [Module B API](module-b-api.md) · [Threat controls](module-b-threat-controls.md)
- Phase-0 scenario owned by Module B: **R7 → T02**

---

## 1. What happened in this module

**Backend** — the administration API (dashboard, users, roles/bans, audit viewer, site
settings) was delivered securely by the backend owner. For the lab we introduced the one
assigned scenario, **R7**, with a `// [VULN:R7]` tag and a Phase-3 remediation note. All
other admin routes keep their `SessionAuthGuard + RolesGuard + AuthOriginGuard` controls.
Backend unit suite passes (59 tests); `nest build` clean.

**Frontend** — built the admin console as a role-gated section (`/admin`, ADMIN only):
- Dashboard with user/product/order statistics.
- User management: search + role/status filters, inline role change, ban/unban.
- Audit log viewer with action filter and pagination.
- Site settings editor (branding, registration, maintenance; currency read-only).

Typed client in [lib/admin.ts](../app/web/src/lib/admin.ts); pages under
[features/admin/](../app/web/src/features/admin/). `npm run build` and `oxlint` pass.

---

## 2. Pages / screens you can visit

The **Admin** link appears in the top bar only for ADMIN accounts. Routes are guarded
client-side *and* server-side (the UI guard is usability only).

| Route | What it does |
|---|---|
| `/admin` | Dashboard — totals for users (by status and role), products, orders. |
| `/admin/users` | User table — search, filter by role/status, change role, ban/unban. |
| `/admin/audit` | Audit log — filter by action, paginated; shows actor, action, entity, IP, time. |
| `/admin/settings` | Site settings — edit branding/registration/maintenance; currency is read-only. |

Sign in as the seeded `admin` account (`VulnMartDemo123!`) to reach these.

---

## 3. Dummy / placeholder data

None. Every admin screen reads live data from the API (seeded fixtures: 9 users, etc.).

---

## 4. Where the vulnerability is (Module B: 1 of the 20 selected)

| ID | Scenario → threat | Location | Reachable via |
|---|---|---|---|
| **R7** | Broken function-level authorization in user management → T02 | [admin.controller.ts:52](../app/api/src/modules/admin/admin.controller.ts#L52) | `GET /api/v1/admin/users` and `/admin/users/:id` with **any** authenticated session (CUSTOMER/SELLER), not just ADMIN. |

**Root cause.** The admin controller is `@Roles([Role.ADMIN])` at the class level, but the
two user-read handlers carry a handler-level `@Roles([ADMIN, SELLER, CUSTOMER])` override.
`RolesGuard` reads the handler decorator first, so the admin-only rule is bypassed for
those routes. **Impact:** any logged-in customer can enumerate the entire user directory —
usernames, emails, roles, ban/deletion status — a classic Broken Function Level
Authorization (OWASP API5) / T02 privileged-surface bypass.

**Reproduce (authorized lab):** log in as `customer1`, then request
`GET /api/v1/admin/users` with the session cookie → `200` with the full user list instead
of `403`.

**Note — the mutations are still protected.** Role change, ban/unban, settings and
category/review writes keep both the `RolesGuard` *and* the in-transaction
`AdminAccessService` admin re-check, so this scenario is scoped to the user-read surface as
a single, clean root cause. Phase 3 removes the two handler overrides so the class-level
`[Role.ADMIN]` applies again.

The remaining admin-area threat **E31** (legacy `/api/v0` missing authorization) belongs to
Module F (versioned API) and is not implemented here.

---

## 5. Next steps

1. When Module D/E land, surface their admin-relevant data (orders, files) on the
   dashboard and add any new settings keys.
2. Add the R7 entry to the controlled `VULNS.md` manifest and a security test under
   `tests/security/`.
3. Phase 3: remove the two `@Roles` overrides in `admin.controller.ts`; a regression test
   should assert `403` for non-admin callers on `/admin/users`.

---

## 6. Quick verification

```powershell
cd app/api; npx jest --runInBand      # 59 passed
npx nest build                        # clean
cd ../web; npm run build ; npm run lint
# Full stack (Docker running): docker compose up -d --build  →  http://127.0.0.1:3000/
```
