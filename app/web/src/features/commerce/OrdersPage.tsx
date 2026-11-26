import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  commerceApi,
  type OrderStatus,
  type OrderSummary,
} from '../../lib/commerce'
import { errorMessage } from '../../lib/http'
import { Alert, Badge, Pagination, Spinner } from '../../components/ui'

const STATUS_TONE: Record<OrderStatus, 'neutral' | 'green' | 'blue' | 'amber' | 'red'> = {
  PENDING: 'amber',
  PAID: 'green',
  PROCESSING: 'blue',
  SHIPPED: 'blue',
  DELIVERED: 'green',
  CANCELLED: 'red',
}

export function OrdersPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    commerceApi
      .listOrders(page)
      .then((res) => {
        setOrders(res.data)
        setTotalPages(res.pagination.totalPages)
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }, [page])

  if (loading) return <Spinner />

  return (
    <>
      <h1 className="page-title">Your orders</h1>
      <Alert kind="error">{error}</Alert>
      {orders.length === 0 ? (
        <p className="muted">
          You haven't placed any orders yet. <Link to="/">Start shopping →</Link>
        </p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Date</th>
                <th>Status</th>
                <th>Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="mono">{o.id.slice(0, 8)}…</td>
                  <td>{new Date(o.createdAt).toLocaleDateString()}</td>
                  <td>
                    <Badge tone={STATUS_TONE[o.status]}>{o.status}</Badge>
                  </td>
                  <td>
                    {o.currency} {o.total}
                  </td>
                  <td>
                    <Link to={`/orders/${o.id}`}>View</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} onPage={setPage} />
    </>
  )
}
