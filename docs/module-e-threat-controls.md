# Module E threat controls

The course assignment requires the file manager, uploads and downloads, import, export, and remote fetching. The supplied handoff assigns R5, E32, E36, and E37 to Module E. The course PDF identifies the elective categories below. The original team Phase 0 model was unavailable to verify the exact project mappings, including the R5 scenario and its assignment. The agreed Phase 0 inventory remains in the [README](../README.md#security-course-workflow).

| Handoff ID | Functional surface and controls |
|---|---|
| R5 | File handling controls documented here include content validation, normalized raster images, owner-only management, and private document delivery. The precise Phase 0 mapping remains to be checked against the team's model. |
| E32 | Download and deletion accept a file UUID. The service authorizes the metadata record before using a generated, validated storage key inside the API-only volume. Safe attachment headers use the filename separately. |
| E36 | Remote fetching requires an exact configured URL, approves all resolved addresses, and pins the HTTP(S) connection to an approved address. The server rejects redirects and enforces a response cap and total deadline. |
| E37 | XML import uses `saxes` with application-level DTD rejection and no external resolver. Bounded UTF-8 input, a fixed element structure, and catalog validation apply before the seller-owned batch commits. |

Session and role guards check live access. Mutations use trusted origins and revalidate the account and session before the database write. All file routes apply maintenance. Public access requires a normalized raster image owned by an active account. CSV product export scopes rows to the active seller and formats formula-like cells defensively.

These controls describe the new functional backend. Earlier module control documents preserve standalone backend verification. The integrated A–D lab includes educational behavior documented in the respective implementation summaries. The Module E UI and assigned educational scenarios are pending teammate work. Manual browser integration and full security scenario verification remain deferred. See the [Module E API verification record](module-e-api.md#verification).
