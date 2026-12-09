# SAST-01 — remediation & proof (dependency advisory)

**Finding (Phase 2, part 2b):** `cross-spawn` 7.0.0–7.1.0 — ReDoS / command-injection class
advisories (e.g. GHSA-ghv9-86vm-4v8m), flagged by `npm audit` in `app/api`.

This is a build/test-time transitive dependency, not an endpoint, so §9.2's "real attack over
the network" rule cannot apply to it. Its fix is proven with the SAST tool itself.

**Fix:** bump the dependency (root cause = outdated transitive package).

```powershell
cd app/api
npm audit                       # BEFORE: shows the cross-spawn advisory
npm audit fix                   # or: npm install cross-spawn@latest
npm audit                       # AFTER: advisory resolved
```

**Proof for the retest report:** screenshot of `npm audit` before (finding present) and after
(resolved), each showing the git tag/commit. Keep both in `/evidence`.
