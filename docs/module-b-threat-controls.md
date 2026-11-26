# Module B threat controls

The approved Phase 0 inventory maps R7, missing function-level access control, to T02. The affected surfaces are dashboard statistics, user and audit records, role and ban changes, and administrative settings. The completed Module B backend implements the access controls for those surfaces. The assigned educational scenario remains pending teammate work under the approved inventory.

| Surface | Control | Expected behavior |
|---|---|---|
| All nine admin routes | `SessionAuthGuard` establishes the session. `RolesGuard` uses `@Roles([Role.ADMIN])` and checks the live session and current account role in a single query. | A valid session must belong to an active administrator. Missing, expired, revoked, banned, and deleted sessions are rejected with `401`. Authenticated customers and sellers receive `403`. |
| Admin PATCH routes | `AuthOriginGuard` checks the configured origin. Server-side DTO validation and setting-specific validation enforce the request shape. | Nonmatching origins receive `403`. Invalid input receives `400`. |
| Privileged mutations | `AdminAccessService` locks and revalidates the acting account and session. Account state changes and account deletion use a shared PostgreSQL transaction lock before counting active administrators. | A mutation using invalidated privileges is rejected. Concurrent supported account changes retain at least one active administrator. Self-modification through the admin user routes is rejected. |
| Roles and bans | The target account is locked before changing its state. Role changes revoke existing sessions. Bans also invalidate outstanding password-reset tokens. | Revoked sessions remain invalid after unbanning. Account ownership and marketplace history are preserved. |
| Audit integrity | `AuditService.record` uses the caller's transaction. The viewer reads approved Module B, C, and D action types and returns a limited actor projection. Nginx replaces the forwarded address and Express trusts the configured single proxy hop. | A failed audit write rolls back the corresponding mutation. No-op requests create no event. Module B has no audit mutation route. |
| Settings and public access | The administrative API uses an explicit key list, with currency read-only. Registration consults the policy in its account-creation transaction. Module C applies `MaintenanceGuard` to public, seller, and customer catalog operations. | Public callers see only branding, registration, maintenance, and currency. Designated catalog routes return `503` during maintenance. Administrative catalog writes remain available. |

## Verification criteria

- Exercise every admin route as an administrator, a seller, a customer, and an anonymous caller. Check that the same rules apply through Nginx and that a disallowed origin cannot authorize a write.
- Check that role and ban changes revoke prior sessions, bans consume outstanding reset tokens, and protected routes reject banned or deleted accounts. Verify that user records and audit actors return only documented fields.
- Run overlapping administrative mutations. Confirm that actor revalidation prevents a second mutation from a newly invalid session and that the final active administrator cannot delete their own account.
- Force an audit insert to fail in a disposable database. Confirm that user state, credentials' validity, and the prior setting value remain consistent. Verify that retrying an unchanged request leaves the audit count and setting timestamp unchanged.

## Independent backend verification

The NestJS build succeeded. The independent run passed 55/55 unit tests across 6/6 suites in 1.478 seconds and 7/7 end-to-end tests across 2/2 suites in 3.197 seconds, with zero failures or skips. The isolated Docker stack connected to PostgreSQL with all nine seeded users. See the [API contract and verification record](module-b-api.md#independent-local-verification).

A later independent run at catalog commit `56d1519` passed all six Module B live regressions. Module C's live suite also checked that both modules' events are accessible through the existing admin viewer. See the [catalog verification record](module-c-api.md#verification).

## Handoff and limitations

The Module A profile role-write behavior is already integrated into the lab. The shared administrator-count check now prevents that path from removing the final active administrator. The existing Module A lab behavior still affects the trustworthiness of identities that enter Module B. Module A remediation is separate from verifying Module B's route-level controls.

The administration UI, frontend/backend integration, and the assigned educational scenario remain pending teammate work. Full Module B integration requires review and testing of those pieces. Module D applies the maintenance guard to its customer and wallet routes. Module E will apply it to designated file routes. Phase 3 network-level security regression tests remain a separate deliverable. See the [catalog maintenance behavior](module-c-api.md#errors-and-maintenance-handling) and [transactions access rules](module-d-api.md#routes-and-access).
