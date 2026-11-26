# Module A — Implementation Summary (Accounts & Authentication)

Status: **implemented** on branch `feature/backend-auth`. Covers the backend auth API
(already present) plus the React account UI and the seven Module-A lab vulnerabilities.
This document is internal lab notes for the team; it is **not** the controlled
`VULNS.md` manifest and should not be published outside the course.

- Related contracts: [Module A API](module-a-api.md) · [Threat controls](module-a-threat-controls.md)
- Phase-0 source: the team threat model (R1–R8, E1…E43 selection)

---

## 1. What happened in this module

**Backend (`app/api`)** — the NestJS auth module was already written *securely*. For the
lab we re-introduced the seven Phase-0 vulnerabilities that belong to Module A, each with
a distinct root cause and a `// [VULN:<id>] (T##)` code tag plus a Phase-3 remediation
note. The unit specs that encoded the secure contract were updated to the current
("v1-vulnerable") behaviour, also marked. Full backend unit suite passes (54 tests);
`nest build` is clean.

**Frontend (`app/web`)** — built the React account screens on top of the Vite scaffold and
added a simple storefront shell so the app looks like a normal marketplace:
- Router (`react-router-dom`) + a dev-only Vite `/api` proxy to the Docker backend.
- Typed API client, auth context/session state, reusable UI components, and a refreshed
  stylesheet (light/dark).
- `npm run build` and `oxlint` pass.

> **Note on the storefront:** the home page (hero + product grid) is an **extension**
> beyond Module A. It exists only to make the app feel like a real store. The catalog,
> cart and checkout are Modules C/D and are **not** implemented yet — those cards use
> placeholder data (see §3).

---

## 2. Pages / screens you can visit

Served at `http://127.0.0.1:3000/` (Docker) or `http://127.0.0.1:5173/` (`npm run dev`).

| Route | Auth needed | What it does |
|---|---|---|
| `/` | No | Storefront home: hero, category chips, featured-product grid. **Placeholder** display only. |
| `/register` | No | Create a CUSTOMER account (username, email, 12–128 char password). |
| `/login` | No | Log in with username **or** email. Honours a `returnTo` query param. |
| `/forgot-password` | No | Request a password-reset email (always returns the same neutral confirmation). |
| `/reset-password` | No | Opened from the email link (`/reset-password#token=…`); sets a new password. |
| `/account` | **Yes** | Profile edit, profile photo upload, change password, "sign out everywhere", delete account. Redirects to `/login` if not authenticated. |

Backend endpoints behind these are documented in [module-a-api.md](module-a-api.md).

**Test accounts (from the DB seed, not frontend data):** `admin`, `seller1`–`seller3`,
`customer1`–`customer5`, all with the dev-only password `VulnMartDemo123!`. Reset mail is
captured by the internal **Mailpit** service (see the API doc for how to read it).

---

## 3. Dummy / placeholder data (to be replaced)

All of this lives in the frontend only and has **no backend behind it yet**:

| Where | File | What's fake |
|---|---|---|
| Featured products (8 items) | [HomePage.tsx](../app/web/src/features/home/HomePage.tsx) `PRODUCTS` | Names, prices, ratings, emoji thumbnails — hard-coded. |
| Category chips | [HomePage.tsx](../app/web/src/features/home/HomePage.tsx) `CATEGORIES` | Static labels; clicking does nothing. |
| "Add" / "View all" buttons | [HomePage.tsx](../app/web/src/features/home/HomePage.tsx) | No handlers — cart/catalog not built. |
| Hero copy | [HomePage.tsx](../app/web/src/features/home/HomePage.tsx) | Marketing text only. |

Everything on the **auth/account** screens is real and talks to the live API.

---

## 4. Where the vulnerabilities are (Module A: 7 of the 20 selected)

Each has a code tag `// [VULN:<id>]`. Grep anytime with:
`grep -rn "\[VULN:" app/api/src --include=*.ts`

| ID | Phase-0 scenario → threat | Location | Reachable via |
|---|---|---|---|
| **R6** | Missing cookie flags **and** session not revoked on logout → T04 | cookie flags: [auth-http.ts:30](../app/api/src/modules/auth/auth-http.ts#L30); logout: [auth.controller.ts:98](../app/api/src/modules/auth/auth.controller.ts#L98) | Inspect `vm_session` cookie (no HttpOnly/Secure); reuse a captured session ID after `POST /logout`. |
| **R8** | Sensitive data exposure in user API response → T11 | [session.service.ts:51](../app/api/src/modules/auth/services/session.service.ts#L51) & [:89](../app/api/src/modules/auth/services/session.service.ts#L89); type at [session-auth.guard.ts:22](../app/api/src/modules/auth/guards/session-auth.guard.ts#L22) | `GET /api/v1/auth/me` returns `passwordHash`, `createdAt`, `updatedAt`, `isBanned`, `deletedAt`. |
| **R4** | CSRF on authenticated profile update → T07 | [account.controller.ts:31](../app/api/src/modules/auth/account.controller.ts#L31) | `PATCH /api/v1/auth/me` has no origin guard (delete/avatar still do). See HTTP caveat below. |
| **E11** | Open redirect in post-login return URL → T12 | [auth.controller.ts:69](../app/api/src/modules/auth/auth.controller.ts#L69) | `POST /login` with `returnTo: "https://evil.example"` → echoed back raw; the UI follows absolute URLs off-site. |
| **E16** | Username enumeration through login responses → T09 | [auth.service.ts:101](../app/api/src/modules/auth/auth.service.ts#L101) | `POST /login` returns "No account found…" vs "Incorrect password" (and skips the constant-time dummy hash). |
| **E20** | Host-header password-reset poisoning → T09 | controller: [password-reset.controller.ts:28](../app/api/src/modules/auth/password-reset.controller.ts#L28); link build: [password-reset.service.ts:95](../app/api/src/modules/auth/services/password-reset.service.ts#L95) | `POST /forgot-password` with a spoofed `Host:` header → reset link in the email points at the attacker's host. |
| **E29** | Mass assignment of privileged field → T02 | DTO: [profile.dto.ts:39](../app/api/src/modules/auth/dto/profile.dto.ts#L39); write: [profile.service.ts:29](../app/api/src/modules/auth/services/profile.service.ts#L29) & [:47](../app/api/src/modules/auth/services/profile.service.ts#L47) | `PATCH /api/v1/auth/me` with `{"role":"ADMIN"}` → a CUSTOMER self-promotes. |

**Did I implement the ones you asked for?** Yes — all seven Module-A vulnerabilities
(R4, R6, R8, E11, E16, E20, E29) are in place with tags and passing build/tests.

**The other 13 selected vulnerabilities are NOT in this module** (they belong to later
modules): R1/R2/R3/R5/R7, E1/E8/E31/E32/E36/E37/E42/E43 — catalog, reviews, orders,
files, admin, commerce and the legacy API.

### Caveat on R4 (CSRF) over plain HTTP
The server-side root cause (no origin check / no CSRF token on `PATCH /me`) is fully
present. A real cross-site browser exploit also needs the cookie to ride cross-site, which
requires `SameSite=None; Secure` — and browsers only allow that over HTTPS. So on the
plain-HTTP lab the cookie stays `SameSite=Lax` (to keep login working). Demonstrate the
full chain under the HTTPS `PUBLIC_APP_ORIGIN` profile, or prove the missing guard
directly with a cross-origin request that carries the session cookie.

---

## 5. Next steps

**Replace the placeholder storefront** (Modules C/D, backend owner provides the APIs):
1. Swap `PRODUCTS`/`CATEGORIES` in `HomePage.tsx` for a real catalog API (product list,
   search/filter/sort/pagination) and add a product-detail page.
2. Wire category chips to filtering and "Add" to a real cart + checkout + wallet flow.
3. Add seller product CRUD screens and the admin dashboard (Modules C/B).

**Module A polish:**
4. Optional: email-change confirmation UX, avatar crop/preview, better error toasts.
5. Add frontend tests for the account flows.

**Course deliverables:**
6. Add the seven Module-A entries to the controlled `VULNS.md` manifest (per course rules).
7. Add security tests under `tests/security/` and the `sec-test` Makefile target.
8. Keep secure-contract assertions as the Phase-3 regression target — when remediating,
   revert each `[VULN]` site and flip its updated spec back to the secure expectation.

---

## 6. Quick verification

```powershell
# Backend
cd app/api; npm ci; npx prisma generate --schema ../../db/schema.prisma
npx jest --runInBand        # 54 passed
npx nest build              # clean

# Frontend
cd ../web; npm install
npm run build ; npm run lint

# Full stack (needs Docker Desktop running)
docker compose up -d --build   # http://127.0.0.1:3000/
```
