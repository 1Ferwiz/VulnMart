// Typed client for the Module B Administration API. See docs/module-b-api.md.
import {
  apiRequest,
  jsonBody,
  queryString,
  type Paginated,
  type Role,
} from './http'

export interface DashboardStats {
  users: {
    total: number
    active: number
    banned: number
    deleted: number
    byRole: Record<Role, number>
  }
  products: { total: number; active: number }
  orders: { total: number }
}

export interface AdminUser {
  id: string
  username: string
  email: string
  role: Role
  isBanned: boolean
  deletedAt: string | null
  avatarUrl: string | null
  createdAt: string
  updatedAt: string
}

export interface AuditLog {
  id: string
  actorId: string | null
  actor: { id: string; username: string } | null
  action: string
  entityType: string
  entityId: string
  details: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

export interface SiteSetting {
  key: string
  value: Record<string, unknown>
  description: string | null
  updatedAt: string
  editable: boolean
}

export interface UserQuery {
  search?: string
  role?: Role
  status?: 'ACTIVE' | 'BANNED' | 'DELETED'
  sortBy?: 'createdAt' | 'username' | 'email'
  sortOrder?: 'asc' | 'desc'
  page?: number
  limit?: number
}

export const adminApi = {
  dashboard: () => apiRequest<DashboardStats>(`/admin/dashboard`),

  listUsers: (query: UserQuery = {}) =>
    apiRequest<Paginated<AdminUser>>(`/admin/users${queryString({ ...query })}`),

  getUser: (id: string) => apiRequest<AdminUser>(`/admin/users/${id}`),

  changeRole: (id: string, role: Role) =>
    apiRequest<AdminUser>(`/admin/users/${id}/role`, jsonBody({ role }, 'PATCH')),

  changeBan: (id: string, isBanned: boolean, reason?: string) =>
    apiRequest<AdminUser>(
      `/admin/users/${id}/ban`,
      jsonBody({ isBanned, ...(reason ? { reason } : {}) }, 'PATCH'),
    ),

  listAuditLogs: (
    query: { action?: string; entityType?: string; page?: number } = {},
  ) => apiRequest<Paginated<AuditLog>>(`/admin/audit-logs${queryString({ ...query })}`),

  listSettings: () => apiRequest<{ data: SiteSetting[] }>(`/admin/settings`),

  updateSetting: (key: string, value: Record<string, unknown>) =>
    apiRequest<SiteSetting>(`/admin/settings/${key}`, jsonBody({ value }, 'PATCH')),
}
