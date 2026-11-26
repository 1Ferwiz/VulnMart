import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { commerceApi, type OrderDetail } from '../../lib/commerce'
import { errorMessage } from '../../lib/http'
import { Alert, Badge, Button, Card, Spinner } from '../../components/ui'

export function OrderDetailPage() {
  const { id = '' } = useParams()
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    commerceApi
      .getOrder(id)
      .then(setOrder)
      .catch((err) => setError(errorMessage(err, 'Order not found.')))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) return <Spinner />
  if (error || !order)
    return (
      <div className="narrow">
        <Alert kind="error">{error || 'Order not found.'}</Alert>
        <p className="aside">
          <Link to="/orders">← Back to orders</Link>
        </p>
      </div>
    )

  return (
    <>
      <p className="crumbs">
        <Link to="/orders">Orders</Link> / {order.id.slice(0, 8)}…
      </p>
      <div className="section-head">
        <h1 className="page-title" style={{ margin: 0 }}>
          Order <span className="mono">{order.id.slice(0, 8)}…</span>
        </h1>
        <Badge tone="green">{order.status}</Badge>
      </div>

      <Card
        title="Items"
        action={
          <a
            href={commerceApi.invoiceUrl(order.id)}
            download={`invoice-${order.id}.csv`}
          >
            <Button variant="ghost" className="btn-sm">
              Download invoice (CSV)
            </Button>
          </a>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Unit price</th>
                <th>Qty</th>
                <th>Line total</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((it) => (
                <tr key={it.id}>
                  <td>
                    <Link to={`/products/${it.productId}`}>
                      {it.productName}
                    </Link>
                  </td>
                  <td>${it.unitPrice}</td>
                  <td>{it.quantity}</td>
                  <td>${it.lineTotal}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="totals">
          <div className="summary-row">
            <span>Subtotal</span>
            <span>
              {order.currency} {order.subtotal}
            </span>
          </div>
          {order.coupon && (
            <div className="summary-row">
              <span>Discount ({order.coupon.code})</span>
              <span>
                −{order.currency} {order.discountTotal}
              </span>
            </div>
          )}
          <div className="summary-row total">
            <strong>Total</strong>
            <strong>
              {order.currency} {order.total}
            </strong>
          </div>
        </div>
      </Card>
    </>
  )
}
