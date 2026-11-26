import { useEffect, useState } from 'react'
import { adminApi, type DashboardStats } from '../../lib/admin'
import { errorMessage } from '../../lib/http'
import { Alert, Spinner } from '../../components/ui'

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat">
      <span className="stat-value">{value.toLocaleString()}</span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

export function AdminDashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    adminApi
      .dashboard()
      .then(setStats)
      .catch((err) => setError(errorMessage(err)))
  }, [])

  if (error) return <Alert kind="error">{error}</Alert>
  if (!stats) return <Spinner />

  return (
    <div className="stack">
      <div className="stat-grid">
        <Stat label="Total users" value={stats.users.total} />
        <Stat label="Active" value={stats.users.active} />
        <Stat label="Banned" value={stats.users.banned} />
        <Stat label="Deleted" value={stats.users.deleted} />
      </div>
      <div className="stat-grid">
        <Stat label="Customers" value={stats.users.byRole.CUSTOMER} />
        <Stat label="Sellers" value={stats.users.byRole.SELLER} />
        <Stat label="Admins" value={stats.users.byRole.ADMIN} />
      </div>
      <div className="stat-grid">
        <Stat label="Products" value={stats.products.total} />
        <Stat label="Active products" value={stats.products.active} />
        <Stat label="Orders" value={stats.orders.total} />
      </div>
    </div>
  )
}
