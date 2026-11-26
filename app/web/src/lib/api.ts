// Typed client for the Module A Accounts API.
// Same-origin requests; the browser manages the vm_session cookie. See
// docs/module-a-api.md for the authoritative contract.

const BASE = '/api/v1/auth'

export type Role = 'CUSTOMER' | 'SELLER' | 'ADMIN'

export interface PublicUser {
  id: string
  username: string
  email: string
  role: Role
  avatarUrl?: string | null
  // NOTE (lab): the v1-vulnerable backend over-exposes the fields below through
  // GET /me (Phase-0 scenario R8 / T11). They are typed here so the UI can surface the
  // leak for red/blue evidence; a patched backend will stop returning them.
  passwordHash?: string
  isBanned?: boolean
  deletedAt?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface ApiError {
  statusCode: number
  message: string | string[]
  error?: string
  retryAfter?: string | null
}

export class ApiRequestError extends Error {
  readonly status: number
  readonly body: ApiError | null
  constructor(status: number, body: ApiError | null) {
    const msg = body
      ? Array.isArray(body.message)
        ? body.message.join(', ')
        : body.message
      : `Request failed (${status})`
    super(msg)
    this.name = 'ApiRequestError'
    this.status = status
    this.body = body
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'same-origin',
    ...options,
  })

  if (res.status === 204) return undefined as T

  let body: unknown = null
  const text = await res.text()
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = { statusCode: res.status, message: text }
    }
  }

  if (!res.ok) {
    const err = (body ?? null) as ApiError | null
    if (err && res.headers.has('retry-after')) {
      err.retryAfter = res.headers.get('retry-after')
    }
    throw new ApiRequestError(res.status, err)
  }

  return body as T
}

function jsonBody(data: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }
}

export interface LoginResult {
  user: PublicUser
  expiresAt: string
  returnTo?: string
}

export const authApi = {
  register: (data: { username: string; email: string; password: string }) =>
    request<PublicUser>('/register', jsonBody(data)),

  login: (data: { identifier: string; password: string; returnTo?: string }) =>
    request<LoginResult>('/login', jsonBody(data)),

  me: () => request<{ user: PublicUser }>('/me', { method: 'GET' }),

  logout: () => request<void>('/logout', { method: 'POST' }),

  logoutAll: () => request<void>('/logout-all', { method: 'POST' }),

  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    request<void>('/change-password', jsonBody(data)),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/forgot-password', jsonBody({ email })),

  resetPassword: (data: { token: string; newPassword: string }) =>
    request<void>('/reset-password', jsonBody(data)),

  // PATCH /me. `role` is included deliberately: the v1-vulnerable backend accepts it
  // (Phase-0 scenario E29 / T02 privileged-field mass assignment). A patched backend
  // ignores or rejects it.
  updateProfile: (data: {
    username?: string
    email?: string
    currentPassword?: string
    role?: Role
  }) =>
    request<{ user: PublicUser }>('/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  deleteAccount: (currentPassword: string) =>
    request<void>('/me', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword }),
    }),

  uploadAvatar: (file: File) => {
    const form = new FormData()
    form.append('avatar', file)
    return request<{ avatarUrl: string }>('/me/avatar', {
      method: 'PUT',
      body: form,
    })
  },

  avatarUrl: () => `${BASE}/me/avatar`,
}
