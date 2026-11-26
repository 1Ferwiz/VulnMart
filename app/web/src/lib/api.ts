// Typed client for the Module A Accounts API. See docs/module-a-api.md.
import { apiRequest, jsonBody, type Role } from './http'

export { ApiRequestError } from './http'
export type { Role } from './http'

export interface PublicUser {
  id: string
  username: string
  email: string
  role: Role
  avatarUrl?: string | null
  // NOTE (lab): the v1-vulnerable backend over-exposes the fields below through GET /me
  // (Phase-0 scenario R8 / T11). Typed here so the account screen can surface the leak.
  passwordHash?: string
  isBanned?: boolean
  deletedAt?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface LoginResult {
  user: PublicUser
  expiresAt: string
  returnTo?: string
}

const req = <T>(path: string, options?: RequestInit) =>
  apiRequest<T>(`/auth${path}`, options)

export const authApi = {
  register: (data: { username: string; email: string; password: string }) =>
    req<PublicUser>('/register', jsonBody(data)),

  login: (data: { identifier: string; password: string; returnTo?: string }) =>
    req<LoginResult>('/login', jsonBody(data)),

  me: () => req<{ user: PublicUser }>('/me', { method: 'GET' }),

  logout: () => req<void>('/logout', { method: 'POST' }),

  logoutAll: () => req<void>('/logout-all', { method: 'POST' }),

  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    req<void>('/change-password', jsonBody(data)),

  forgotPassword: (email: string) =>
    req<{ message: string }>('/forgot-password', jsonBody({ email })),

  resetPassword: (data: { token: string; newPassword: string }) =>
    req<void>('/reset-password', jsonBody(data)),

  // `role` is accepted by the v1-vulnerable backend (E29 mass assignment); the UI does
  // not send it, but it stays in the type so the lab path is reachable from code.
  updateProfile: (data: {
    username?: string
    email?: string
    currentPassword?: string
    role?: Role
  }) => req<{ user: PublicUser }>('/me', jsonBody(data, 'PATCH')),

  deleteAccount: (currentPassword: string) =>
    req<void>('/me', jsonBody({ currentPassword }, 'DELETE')),

  uploadAvatar: (file: File) => {
    const form = new FormData()
    form.append('avatar', file)
    return req<{ avatarUrl: string }>('/me/avatar', {
      method: 'PUT',
      body: form,
    })
  },

  avatarUrl: () => `/api/v1/auth/me/avatar`,
}
