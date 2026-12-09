// Central configuration for the security suite. Every value can be overridden by an
// environment variable so the same tests run against the local Docker stack on any OS.
export const BASE_URL = (process.env.VM_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
export const ORIGIN = process.env.VM_ORIGIN || BASE_URL; // allowed Origin for state-changing requests
export const MAILPIT_URL = (process.env.VM_MAILPIT_URL || 'http://127.0.0.1:8025').replace(/\/$/, '');
export const DATABASE_URL =
  process.env.VM_DATABASE_URL ||
  'postgresql://vulnmart:vulnmart_dev_only@127.0.0.1:5433/vulnmart';
// Seed fixture password (synthetic, documented in the README). Never a real credential.
export const SEED_PASSWORD = process.env.VM_SEED_PASSWORD || 'VulnMartDemo123!';
// A strong synthetic password for accounts the tests create themselves.
export const TEST_PASSWORD = 'SecurityTestPw123!';
// Deterministic seed order ids (db/seed.ts fixtureUuid '80000000').
export const SEED_ORDER = (n) => `80000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const SEED_PRODUCT = (n) => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
