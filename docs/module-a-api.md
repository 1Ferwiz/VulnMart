# Module A Accounts API

Use relative URLs with the Docker-served frontend at `http://localhost:3000`. The API prefix is `/api/v1/auth`. The routes below are relative to that prefix.

The browser manages the `vm_session` cookie. Use same-origin requests with `credentials: 'same-origin'` (the fetch default). The session lasts 24 hours and the cookie is HttpOnly and SameSite=Lax. An HTTPS `PUBLIC_APP_ORIGIN` enables the Secure flag. The Docker loopback HTTP origins are `http://localhost:3000` and `http://127.0.0.1:3000`; choose one consistently during a browser session.

Every POST, PATCH, PUT and DELETE requires the browser's matching `Origin` header. Browsers set it automatically. Terminal clients should supply it explicitly. Setting `PUBLIC_APP_ORIGIN` replaces the two default origins with the configured origin and also sets the origin used in reset links. Send JSON bodies with `Content-Type: application/json`, except for avatar upload. A successful `204` response has an empty body.

## Registration and sessions

| Method and route | Cookie required | Request | Success |
|---|---|---|---|
| POST `/register` | No | `{ username, email, password }` | `201` with `{ id, username, email, role, createdAt }`. Creates a CUSTOMER. Send the user to login. |
| POST `/login` | No | `{ identifier, password, returnTo? }`. Identifier is an email or username. | `200` with `{ user: { id, username, email, role }, expiresAt, returnTo? }` and the session cookie. |
| GET `/me` | Yes | None | `200` with `{ user: { id, username, email, role, avatarUrl } }`. |
| POST `/logout` | Yes | None | `204`. Revokes the current session and clears its cookie. |
| POST `/logout-all` | Yes | None | `204`. Revokes all active sessions for the account and clears the cookie. |
| POST `/change-password` | Yes | `{ currentPassword, newPassword }` | `204`. Invalidates pending reset links and active sessions. Clear auth state and prompt for login. |

`id` is a UUID. Dates are ISO 8601 strings. `role` is `CUSTOMER`, `SELLER` or `ADMIN`. Usernames are case-sensitive and contain 3–30 ASCII letters, digits or underscores. Emails are normalized to lowercase. Registration and new passwords use 12–128 characters. Changing the password also requires it to differ from the current one.

`returnTo` accepts a root-relative path up to 1,024 characters. If the supplied destination is unsafe, the response contains `"/"`. Use the returned value for client-side navigation. Omit the field to use the frontend's default destination. The API responds with JSON.

## Emailed password reset

| Method and route | Cookie required | Request | Success |
|---|---|---|---|
| POST `/forgot-password` | No | `{ email }` | `202` with `{ "message": "If the account is eligible, a reset email will be sent." }`. Use the same confirmation UI for every accepted request. |
| POST `/reset-password` | No | `{ token, newPassword }` | `204`. Revokes the recovered account's active sessions and outstanding links and clears the browser cookie. |

The email link targets the frontend route `/reset-password#token=...`. Read the fragment with `URLSearchParams`, retain the token in memory and remove the fragment with `history.replaceState`. Ask for and confirm the new password in the UI and send only `token` and `newPassword`. Redirect to login after success. A link expires after 30 minutes and can be used once. If the link is invalid or expired, direct the user back to the forgot-password form.

Docker Compose captures mail inside the `mailpit` service. The API builds links using `http://localhost:3000` by default. The local inbox can be inspected from the API container. Use synthetic test accounts:

```powershell
docker compose exec -T api node -e "fetch('http://mailpit:8025/api/v1/messages').then(r => r.json()).then(d => console.log(d.messages.map(m => ({ id: m.ID, to: m.To, subject: m.Subject }))))"
```

A `202` acknowledges an in-process request. SMTP delivery is asynchronous, and an API restart can interrupt it. An eligible account can request another email after one minute. A `503` means the application could not accept another request yet. The React reset screen belongs to the frontend integration.

## Profile, avatar and account deletion

| Method and route | Cookie required | Request | Success |
|---|---|---|---|
| PATCH `/me` | Yes | `{ username?, email?, currentPassword? }`. Provide at least one profile field. `email` requires `currentPassword`. | `200` with the same `{ user }` shape as GET `/me`. Email changes invalidate outstanding reset links. |
| PUT `/me/avatar` | Yes | `multipart/form-data` with one file field named `avatar`. | `200` with `{ avatarUrl: "/api/v1/auth/me/avatar" }`. |
| GET `/me/avatar` | Yes | None | `200 image/webp` for the signed-in user, or `404` when no avatar exists. |
| DELETE `/me` | Yes | `{ currentPassword }` | `204`. Soft-deletes the account, clears its cookie, revokes sessions and removes avatar bytes and reset records. |

`avatarUrl` is nullable. JPEG, PNG and WebP uploads must be at most 2 MiB and at most 16,777,216 input pixels. They are decoded and normalized to static WebP with dimensions up to 256 × 256. When using browser `FormData`, let the browser set the multipart Content-Type. Refresh the image after replacement because its URL is stable. This endpoint serves only the current account's avatar.

Account deletion preserves historical marketplace references and reserves the old username and email. Clear frontend auth state and show a signed-out screen after success.

## Errors

NestJS error responses usually have `{ statusCode, message, error }`, where `message` can be a string or a validation-message array. A reverse proxy can respond with a plain error page, such as for a very large request.

| Status | Meaning |
|---|---|
| `400` | Invalid payload or extra fields, incorrect profile shape, invalid or expired reset token, invalid image content, or unchanged password on change-password. |
| `401` | Invalid credentials, missing or invalid session, or incorrect current password. |
| `403` | Disallowed request origin or account unavailable after valid login credentials. |
| `404` | Avatar absent. |
| `409` | Email or username already in use, or account changed while applying a credential-sensitive update. |
| `413` | Upload exceeds the size limit. |
| `415` | Unsupported avatar format. |
| `429` | Rate limit reached. Respect the `Retry-After` response header when available. |
| `503` | Password reset processing is temporarily busy. |
