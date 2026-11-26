import { useEffect, useState, type FormEvent } from 'react'
import { adminApi, type AdminUser, type UserQuery } from '../../lib/admin'
import { errorMessage, type Role } from '../../lib/http'
import {
  Alert,
  Badge,
  Button,
  Pagination,
  Select,
  Spinner,
} from '../../components/ui'

const ROLES: Role[] = ['CUSTOMER', 'SELLER', 'ADMIN']

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | ''>('')
  const [statusFilter, setStatusFilter] =
    useState<UserQuery['status'] | ''>('')

  const load = () => {
    setLoading(true)
    setError('')
    adminApi
      .listUsers({
        search: search || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
        page,
        limit: 15,
      })
      .then((res) => {
        setUsers(res.data)
        setTotalPages(res.pagination.totalPages)
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(load, [page, roleFilter, statusFilter])

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    setPage(1)
    load()
  }

  const changeRole = async (u: AdminUser, role: Role) => {
    setError('')
    setNotice('')
    try {
      await adminApi.changeRole(u.id, role)
      setNotice(`${u.username} is now ${role}.`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const toggleBan = async (u: AdminUser) => {
    setError('')
    setNotice('')
    try {
      await adminApi.changeBan(u.id, !u.isBanned)
      setNotice(`${u.username} ${u.isBanned ? 'unbanned' : 'banned'}.`)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <div className="stack">
      <form className="toolbar" onSubmit={onSearch}>
        <input
          className="field-input"
          placeholder="Search username or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          value={roleFilter}
          onChange={(e) => {
            setPage(1)
            setRoleFilter(e.target.value as Role | '')
          }}
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => {
            setPage(1)
            setStatusFilter(e.target.value as UserQuery['status'] | '')
          }}
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="BANNED">Banned</option>
          <option value="DELETED">Deleted</option>
        </Select>
        <Button type="submit" variant="ghost">
          Search
        </Button>
      </form>

      <Alert kind="error">{error}</Alert>
      <Alert kind="success">{notice}</Alert>

      {loading ? (
        <Spinner />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.username}</td>
                  <td>{u.email}</td>
                  <td>
                    <select
                      className="field-input compact"
                      value={u.role}
                      disabled={u.deletedAt !== null}
                      onChange={(e) => changeRole(u, e.target.value as Role)}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {u.deletedAt ? (
                      <Badge tone="neutral">Deleted</Badge>
                    ) : u.isBanned ? (
                      <Badge tone="red">Banned</Badge>
                    ) : (
                      <Badge tone="green">Active</Badge>
                    )}
                  </td>
                  <td className="row-actions">
                    <Button
                      variant={u.isBanned ? 'ghost' : 'danger'}
                      className="btn-sm"
                      disabled={u.deletedAt !== null}
                      onClick={() => toggleBan(u)}
                    >
                      {u.isBanned ? 'Unban' : 'Ban'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} onPage={setPage} />
    </div>
  )
}
