import { useEffect, useState } from 'react'
import { adminApi, type AuditLog } from '../../lib/admin'
import { errorMessage } from '../../lib/http'
import { Alert, Pagination, Select, Spinner } from '../../components/ui'

const ACTIONS = [
  'ADMIN_USER_ROLE_CHANGED',
  'ADMIN_USER_BANNED',
  'ADMIN_USER_UNBANNED',
  'ADMIN_SETTING_UPDATED',
  'ADMIN_CATEGORY_CREATED',
  'ADMIN_CATEGORY_UPDATED',
  'ADMIN_CATEGORY_DELETED',
  'ADMIN_REVIEW_DELETED',
]

function label(action: string) {
  return action.replace(/^ADMIN_/, '').replace(/_/g, ' ').toLowerCase()
}

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [action, setAction] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    setError('')
    adminApi
      .listAuditLogs({ action: action || undefined, page })
      .then((res) => {
        setLogs(res.data)
        setTotalPages(res.pagination.totalPages)
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }, [page, action])

  return (
    <div className="stack">
      <div className="toolbar">
        <Select
          value={action}
          onChange={(e) => {
            setPage(1)
            setAction(e.target.value)
          }}
        >
          <option value="">All actions</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {label(a)}
            </option>
          ))}
        </Select>
      </div>

      <Alert kind="error">{error}</Alert>

      {loading ? (
        <Spinner />
      ) : logs.length === 0 ? (
        <p className="muted">No audit events recorded.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{new Date(log.createdAt).toLocaleString()}</td>
                  <td>{log.actor?.username ?? '—'}</td>
                  <td>{label(log.action)}</td>
                  <td>
                    <span className="muted-xs">{log.entityType}</span>
                  </td>
                  <td>
                    <span className="muted-xs">{log.ipAddress ?? '—'}</span>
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
