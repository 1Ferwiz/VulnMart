import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { commerceApi, type Cart } from '../../lib/commerce'
import { errorMessage } from '../../lib/http'
import { Alert, Badge, Button, Card, Spinner } from '../../components/ui'

export function CartPage() {
  const [cart, setCart] = useState<Cart | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [coupon, setCoupon] = useState('')
  const [placing, setPlacing] = useState(false)
  const navigate = useNavigate()

  const load = () => {
    setLoading(true)
    commerceApi
      .getCart()
      .then(setCart)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const setQty = async (productId: string, quantity: number) => {
    setError('')
    try {
      if (quantity < 1) await commerceApi.removeCartItem(productId)
      else setCart(await commerceApi.setCartItem(productId, quantity))
      if (quantity < 1) load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const remove = async (productId: string) => {
    setError('')
    try {
      await commerceApi.removeCartItem(productId)
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const checkout = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setPlacing(true)
    try {
      const order = await commerceApi.checkout(coupon.trim() || undefined)
      navigate(`/orders/${order.id}`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPlacing(false)
    }
  }

  if (loading) return <Spinner />

  const items = cart?.items ?? []

  return (
    <>
      <h1 className="page-title">Your cart</h1>
      <Alert kind="error">{error}</Alert>
      {items.length === 0 ? (
        <p className="muted">
          Your cart is empty. <Link to="/">Browse products →</Link>
        </p>
      ) : (
        <div className="cart-layout">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Price</th>
                  <th>Qty</th>
                  <th>Subtotal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.productId}>
                    <td>
                      <Link to={`/products/${it.productId}`}>{it.name}</Link>
                      {!it.available && (
                        <>
                          {' '}
                          <Badge tone="red">Unavailable</Badge>
                        </>
                      )}
                    </td>
                    <td>${it.unitPrice}</td>
                    <td>
                      <div className="qty">
                        <button
                          type="button"
                          onClick={() => setQty(it.productId, it.quantity - 1)}
                        >
                          −
                        </button>
                        <span>{it.quantity}</span>
                        <button
                          type="button"
                          disabled={it.quantity >= it.stock}
                          onClick={() => setQty(it.productId, it.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td>${it.lineSubtotal}</td>
                    <td>
                      <Button
                        variant="ghost"
                        className="btn-sm"
                        onClick={() => remove(it.productId)}
                      >
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Card title="Order summary">
            <form className="form" onSubmit={checkout}>
              <div className="summary-row">
                <span>Subtotal</span>
                <strong>${cart?.subtotal}</strong>
              </div>
              <label className="field">
                <span className="field-label">Coupon code (optional)</span>
                <input
                  className="field-input"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                  placeholder="SAVE10"
                />
              </label>
              <Button type="submit" className="btn-block" disabled={placing}>
                {placing ? 'Placing order…' : 'Checkout'}
              </Button>
              <p className="field-hint">
                Payment is drawn from your wallet balance.
              </p>
            </form>
          </Card>
        </div>
      )}
    </>
  )
}
