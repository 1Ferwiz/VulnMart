// VulnMart Phase 3 security-test runner.
// Runs one real-attack test per vulnerability. Each test ASSERTS THE SECURE OUTCOME, so it
// FAILS on v1-vulnerable (attack works) and PASSES on v2-patched (attack blocked).
// `make sec-test` runs this and prints a result line per finding; exit code = number of
// tests whose secure assertion did not hold (so v1 exits non-zero, v2 exits 0).
import { readdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { BASE_URL } from './lib/config.mjs';
import { closeDb } from './lib/db.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const testsDir = join(here, 'tests');

// Fixed, documented run order (groups match the remediation guide).
const ORDER = [
  'R6', 'E16', 'E20', 'E29', 'R8', 'E11',           // auth / session
  'R7', 'E31', 'R3', 'R4',                            // access control
  'R1', 'E1',                                         // injection
  'R5', 'E32', 'E36', 'E37',                          // files
  'E42', 'E43',                                       // business logic
  'R2', 'E8',                                         // frontend XSS
];

const filter = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const only = filter.length ? new Set(filter.map((s) => s.toUpperCase())) : null;

const files = (await readdir(testsDir)).filter((f) => f.endsWith('.test.mjs'));
const byId = new Map();
for (const f of files) {
  // pathToFileURL is required on Windows, where a bare C:\... path is not a valid ESM specifier.
  const mod = await import(pathToFileURL(join(testsDir, f)).href);
  if (mod.id) byId.set(mod.id, mod);
}

const ids = ORDER.filter((id) => byId.has(id) && (!only || only.has(id)));

console.log(`\nVulnMart security suite  —  target ${BASE_URL}`);
console.log(`${ids.length} test(s)\n`);

let failed = 0;
const rows = [];
for (const id of ids) {
  const mod = byId.get(id);
  const label = `${id}  ${mod.title}`;
  process.stdout.write(`  …  ${label}\r`);
  const started = Date.now();
  try {
    await mod.run();
    const ms = Date.now() - started;
    console.log(`  PASS  ${label}  (${ms}ms) — attack blocked`);
    rows.push([id, 'PASS', '']);
  } catch (err) {
    failed += 1;
    const ms = Date.now() - started;
    const msg = (err && err.message) ? err.message : String(err);
    console.log(`  FAIL  ${label}  (${ms}ms)`);
    console.log(`        ${msg}`);
    rows.push([id, 'FAIL', msg]);
  }
}

await closeDb().catch(() => {});

console.log(`\n${rows.filter((r) => r[1] === 'PASS').length} passed, ${failed} failed, of ${ids.length}.`);
if (failed > 0) {
  console.log('A FAIL means the attack still works (expected on v1-vulnerable).');
} else {
  console.log('All attacks blocked (expected on v2-patched).');
}
process.exit(failed);
