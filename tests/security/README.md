# VulnMart security tests (Phase 3)

One automated security test per lab vulnerability. Each test performs the **real attack over
HTTP** against the running stack and asserts the **secure** outcome, so every test:

- **fails on `v1-vulnerable`** (the attack works), and
- **passes on `v2-patched`** (the attack is blocked).

No test inspects source code or the database schema to decide pass/fail — the verdict always
comes from the attack's HTTP result. The database is used only to *set up* test data the app
exposes no API for (funding a wallet, creating a single-use coupon, creating a throwaway
account + session so the tests don't trip the login/registration rate limits).

## Prerequisites

1. The stack is running: `docker compose up -d --build` (storefront at http://127.0.0.1:3000).
2. Node.js 20+ and, for the two XSS tests, a Chromium for Playwright.

## Run

```powershell
# from the repo root, with the stack up
.\scripts\sec-test.ps1              # all tests
.\scripts\sec-test.ps1 R1 E42       # only these finding ids
```

or, with GNU make / bash:

```bash
make sec-install    # first time: npm ci + playwright chromium
make sec-test        # run the whole suite
```

Exit code equals the number of tests whose secure assertion did not hold (so the run exits
non-zero on `v1-vulnerable` and zero on `v2-patched`).

## Configuration (environment variables, all optional)

| Variable | Default | Purpose |
|---|---|---|
| `VM_BASE_URL` | `http://127.0.0.1:3000` | App origin under test |
| `VM_DATABASE_URL` | `postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:5433/vulnmart` | Fixture setup only |
| `VM_MAILPIT_URL` | `http://127.0.0.1:8025` | Reads the reset email for E20 |
| `VM_CHROME` | (none) | Path to a Chrome/Chromium binary if not using `playwright install` |

## Layout

- `run.mjs` — discovers the tests, runs them in a fixed order, prints a line per finding.
- `lib/` — `config.mjs`, `http.mjs` (attack/login helpers), `db.mjs` (fixture setup), `browser.mjs`.
- `tests/<ID>_*.test.mjs` — one file per finding, each exporting `id`, `title`, and `run()`.

## Notes

- **R2 / E8** are DOM-based XSS that only execute in a browser, so they use Playwright and
  assert the injected `onerror` handler does **not** run.
- **E42** fires several concurrent checkouts (each on a distinct product so only the shared
  single-use coupon is contended) to trigger the race.
- **SAST-01** (the `cross-spawn` dependency advisory from Phase 2 part 2b) is a build-time
  dependency finding, not a network-reachable attack, so it is proven separately with
  `npm audit` rather than by a test here. See `SAST-01.md`.
