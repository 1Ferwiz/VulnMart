// Shared same-origin API client. The browser manages the vm_session cookie.
// Paths are relative to /api/v1 (e.g. "/products", "/auth/me", "/admin/users").

const BASE = '/api/v1'

export type Role = 'CUSTOMER' | 'SELLER' | 'ADMIN'

export interface ApiError {
  statusCode: number
  message: string | string[]
  error?: string
  retryAfter?: string | null
}

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface Paginated<T> {
  data: T[]
  pagination: Pagination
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

export async function apiRequest<T>(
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

export function jsonBody(data: unknown, method = 'POST'): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }
}

export function queryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  }
  const str = search.toString()
  return str ? `?${str}` : ''
}

export function errorMessage(err: unknown, fallback = 'Request failed.'): string {
  return err instanceof ApiRequestError ? err.message : fallback
}
