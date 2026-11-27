# Module E — Implementation Summary (Files)

Status: **implemented** on branch `feat/frontend-and-back-vuln-files-and-rest-api`. Covers
the React file-manager UI and the four Module-E lab vulnerabilities. Internal lab notes —
not the controlled `VULNS.md` manifest.

- Related contracts: [Module E API](module-e-api.md) · [Threat controls](module-e-threat-controls.md)
- Phase-0 scenarios owned by Module E: **R5 → T08**, **E32 → T08**, **E36 → T10**, **E37 → T10**

---

## 1. What happened in this module

**Backend** — the files API (upload, list, download, delete, XML import, CSV export, remote
fetch) was delivered securely with heavy hardening (magic-byte + deep PDF validation,
image normalization, a UUID-keyed private storage volume, an SSRF allowlist + private-range
blocking, and a DTD-rejecting XML parser). For the lab we re-introduced the four assigned
scenarios, each with a `// [VULN:…]` tag. Backend unit suite passes (66 tests); `nest build`
clean.

**Frontend** — a single file-manager page: upload (with public toggle), your-files table
with open/delete, remote URL fetch, and seller-only XML import + CSV export. Typed client in
[lib/files.ts](../app/web/src/lib/files.ts); page at
[features/files/FilesPage.tsx](../app/web/src/features/files/FilesPage.tsx). The whole UI was
also made responsive in this module. `npm run build` and `oxlint` pass.

---

## 2. Pages / screens you can visit

| Route | Auth | What it does |
|---|---|---|
| `/files` | signed-in | Upload/list/download/delete files, fetch from a URL; sellers also import XML and export CSV. |

Seed accounts: `seller1`–`seller3` (import/export), any customer for upload/download.

---

## 3. Dummy / placeholder data

None — all file operations are live. Files are stored in the API container volume
(`FILE_STORAGE_DIR`), metadata in PostgreSQL (`StoredFile`).

---

## 4. Where the vulnerabilities are (Module E: 4 of the 20 selected)

| ID | Scenario → threat | Location | Reachable via |
|---|---|---|---|
| **R5** | Unrestricted upload in file manager → T08 | validation [file-validation.ts](../app/api/src/modules/files/file-validation.ts); serving [files.service.ts](../app/api/src/modules/files/files.service.ts) + [files.controller.ts](../app/api/src/modules/files/files.controller.ts) | `POST /api/v1/files` with any file type. |
| **E32** | Path traversal in file download → T08 | [file-storage.service.ts](../app/api/src/modules/files/file-storage.service.ts) `readUnsafe`; [files.service.ts](../app/api/src/modules/files/files.service.ts) download; param [files.controller.ts](../app/api/src/modules/files/files.controller.ts) | `GET /api/v1/files/<uuid>?path=../../../../etc/passwd` (no auth). |
| **E36** | SSRF in remote file/image fetch → T10 | [remote-fetch.service.ts](../app/api/src/modules/files/remote-fetch.service.ts) | `POST /api/v1/files/fetch` with an internal URL. |
| **E37** | XXE via XML import → T10 | [import-export.service.ts](../app/api/src/modules/files/import-export.service.ts) `resolveExternalEntities` | `POST /api/v1/files/import` (seller) with a SYSTEM-entity DTD. |

### How each works — verified live on the Docker stack

- **R5.** When validation recognizes no safe type it accepts the file anyway, guesses the
  MIME type from the (attacker-controlled) extension, stores the raw bytes un-normalized,
  and allows any type to be public; public SVG/HTML is served **inline** with its content
  type. Verified: a public `evil.svg` with `onload="alert(document.cookie)"` was accepted
  (`201`) and served as `image/svg+xml` inline → stored XSS via upload.
- **E32.** A `path` query parameter bypasses the metadata lookup/ownership check and is
  read straight from the storage root with `..` allowed. Verified (anonymous):
  `GET /api/v1/files/<uuid>?path=../../../../etc/passwd` returned `root:x:0:0:...`.
- **E36.** The source allowlist and the private/loopback/link-local address blocking (and
  the explicit-port rejection) are all removed. Verified: `POST /files/fetch` with
  `http://api:3000/api/` fetched the internal DB diagnostic, and `http://mailpit:8025/...`
  reached the internal mail API; the response is stored and downloadable (exfiltration).
- **E37.** Before the safe saxes parse, the DTD internal subset is scanned for
  `<!ENTITY name SYSTEM "uri">` and `&name;` references are expanded by reading the URI.
  Verified (seller): importing a product whose `<description>` is `&xxe;` with
  `<!ENTITY xxe SYSTEM "file:///etc/hostname">` created a product whose description was the
  container hostname — local file disclosure (file:// reads; the same path reaches http://
  for SSRF-via-XXE).

### Tests touched
Module E e2e (`app/api/test/module-e.e2e-spec.ts`): the format-validation cases that were
`415`/`400` now assert `201` (R5), and the unconfigured-fetch case asserts `502` instead of
`403` (E36 — the fetch is attempted and fails DNS of the reserved `.test` domain). The
`remote-fetch.service.spec.ts` unit tests were updated to the vulnerable behavior. All marked
`[VULN]`.

---

## 5. Next steps

1. Surface file previews/thumbnails and wire uploaded images into product/avatar flows.
2. Add R5/E32/E36/E37 to the controlled `VULNS.md` manifest and security tests.
3. Phase 3 remediation: restore the 415/public-raster checks (R5), delete `readUnsafe` + the
   `path` param (E32), restore the allowlist + public-range + port checks (E36), and remove
   `resolveExternalEntities` keeping the DTD rejection (E37).

---

## 6. Quick verification

```powershell
cd app/api; npx jest --runInBand        # 66 unit tests
npx nest build                          # clean
cd ../web; npm run build ; npm run lint
# Full stack: docker compose up -d --build  →  http://127.0.0.1:3000/
```
