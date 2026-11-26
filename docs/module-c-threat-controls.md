# Module C threat controls

The approved mappings supplied for the catalog are R1 and E1 → T01, and R2 and E8 → T06. The backend implements the intended controls for each surface. The teammate owns the frontend, integration, and assigned educational scenarios.

| Phase 0 ID | Catalog surface | Backend control and expected behavior |
|---|---|---|
| R1, T01 | Product search and browsing | Prisma binds filter values as parameters. SQL syntax comes from fixed query fragments and an explicit sort allowlist. Filtering, ordering, and pagination run in PostgreSQL. |
| E1, T01 | Category filters | UUID validation runs before the query. Valid UUIDs are bound values. A nonexistent UUID gives an empty page. |
| R2, T06 | Stored product, category, and review content | Bounded strings are stored and returned in JSON. Explicit projections limit public account data. Frontend integration must render these values as text using React's standard escaping. |
| E8, T06 | Search input and results | Search is bounded, literal, and case-insensitive. The API returns matching records. Frontend integration must render the search term and highlighted result text as text nodes. |

The original course assignment confirms the catalog scope. The mappings above come from the supplied Module C specification. The separate original Phase 0 threat model was unavailable during this review, so the mappings could not be checked directly against it. The approved scenario inventory is preserved.

## Authorization and integrity

- Session and role guards establish the acting account before protected routes proceed. The trusted-origin guard checks state-changing requests. Product mutations derive ownership from the authenticated seller, and review mutations derive authorship from the authenticated customer.
- Product and review mutations revalidate account status, role, and session in the database transaction. Review creation and editing also lock and validate the seller and product. Customer review deletion applies ownership independently of product visibility.
- Public catalog queries share the product visibility policy. API projections include public IDs and usernames where appropriate and mask a deleted review author. A product image is a bounded local reference. The API stores it without fetching resources.
- Category name checks run under the established administrator transaction lock. Category deletion and product assignment coordinate through row locks and the foreign key. The database uniqueness constraint ensures one review per product and author.
- Category and moderation writes commit with their audit event or roll back. Module B's audit viewer lists both modules' approved events. Maintenance checks apply to public catalog routes and authorized seller and customer operations. Admin category and review operations remain available.

## Verification and handoff

The independent run at `56d1519` passed the build, 59/59 unit tests, and 15/15 end-to-end tests with zero failures or skips. The combined end-to-end count includes eight catalog tests, six Module B regressions, and one database diagnostic. The catalog checks cover literal search, validated filters and sorting, ownership, role changes, visibility, review uniqueness, category assignment and deletion, rollback, safe response shapes, and maintenance. The [verification record](module-c-api.md#verification) separates this run from the earlier implementation checks and the documentation-review reseed evidence.

The UI, frontend rendering checks, and assigned educational scenarios remain pending teammate work. Phase 3 network-level security regression testing remains a separate deliverable. Module D applies the maintenance guard to commerce routes. Module E still needs to attach it to designated file routes.
