# Module A Phase 0 threat controls

The Phase 0 threat model proposes these scenarios for the lab. The Module A implementation uses the controls below.

| Phase 0 ID | Feature | Control |
|---|---|---|
| R4 | Profile editing and other account changes | Require the configured browser origin for mutations and use a SameSite=Lax session cookie. |
| R6 | Login and logout | Use an HttpOnly opaque cookie with Secure on HTTPS, store a token digest, enforce expiry and revoke sessions server-side. Check credentials under the account lock before creating a session. |
| R8 | User API responses | Select and return explicit profile fields. Keep password hashes, session records and reset records inside the API. |
| E11 | Post-login navigation | Normalize a root-relative path against the configured origin and return it as JSON for the frontend to use. |
| E16 | Login errors | Use the same 401 response for a missing account and incorrect password, perform Argon2 verification in both cases and throttle login attempts. |
| E20 | Emailed password reset | Build links from the configured application origin. Issue a short-lived random token, store its SHA-256 digest and consume it atomically. |
| E29 | Profile editing | Validate a profile DTO with unknown-field rejection and update only username and email. Require password confirmation for email changes. |
