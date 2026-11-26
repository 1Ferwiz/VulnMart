import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  catalogApi,
  type Product,
  type Review,
  type ReviewList,
} from '../../lib/catalog'
import { ApiRequestError, errorMessage } from '../../lib/http'
import { commerceApi } from '../../lib/commerce'
import { useAuth } from '../auth/AuthContext'
import {
  Alert,
  Button,
  Card,
  Select,
  Spinner,
  Stars,
  Textarea,
} from '../../components/ui'

export function ProductDetailPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const [product, setProduct] = useState<Product | null>(null)
  const [reviews, setReviews] = useState<ReviewList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadReviews = useCallback(() => {
    catalogApi
      .listReviews(id, { sortBy: 'createdAt', sortOrder: 'desc' })
      .then(setReviews)
      .catch(() => setReviews(null))
  }, [id])

  useEffect(() => {
    setLoading(true)
    setError('')
    catalogApi
      .getProduct(id)
      .then(setProduct)
      .catch((err) => setError(errorMessage(err, 'Product not found.')))
      .finally(() => setLoading(false))
    loadReviews()
  }, [id, loadReviews])

  if (loading) return <Spinner />
  if (error || !product)
    return (
      <div className="narrow">
        <Alert kind="error">{error || 'Product not found.'}</Alert>
        <p className="aside">
          <Link to="/">← Back to shop</Link>
        </p>
      </div>
    )

  const myReview = reviews?.data.find((r) => r.author.id === user?.id) ?? null

  return (
    <>
      <p className="crumbs">
        <Link to="/">Shop</Link> / {product.category.name ?? 'Product'}
      </p>

      <div className="detail">
        <div className="detail-media">
          {product.imageUrl ? (
            <img src={product.imageUrl} alt={product.name} />
          ) : (
            <span className="thumb-initial lg">
              {(product.name[0] ?? '?').toUpperCase()}
            </span>
          )}
        </div>
        <div className="detail-info">
          <h1>{product.name}</h1>
          <div className="detail-rating">
            {product.reviewCount > 0 ? (
              <>
                <Stars rating={product.averageRating ?? 0} />
                <span className="muted">
                  {product.averageRating} · {product.reviewCount} reviews
                </span>
              </>
            ) : (
              <span className="muted">No reviews yet</span>
            )}
          </div>
          <div className="detail-price">${product.price}</div>
          <p className="detail-seller">
            Sold by <strong>{product.seller.username}</strong>
            {product.stock > 0 ? (
              <span className="stock-ok"> · In stock ({product.stock})</span>
            ) : (
              <span className="stock-out"> · Sold out</span>
            )}
          </p>
          {/* [VULN:R2] (T06) Stored XSS. Seller-controlled product descriptions are
              injected as raw HTML rather than rendered as a text node, so markup saved in
              the description executes in every shopper's browser. Phase 3 renders it as
              text: <p className="detail-desc">{product.description}</p> */}
          <p
            className="detail-desc"
            dangerouslySetInnerHTML={{ __html: product.description }}
          />
          <AddToCart productId={product.id} inStock={product.stock > 0} />
        </div>
      </div>

      <section className="reviews">
        <h2>Customer reviews</h2>
        {user?.role === 'CUSTOMER' && (
          <ReviewForm
            productId={id}
            existing={myReview}
            onSaved={loadReviews}
          />
        )}
        {!reviews ? (
          <Spinner label="Loading reviews…" />
        ) : reviews.data.length === 0 ? (
          <p className="muted">Be the first to review this product.</p>
        ) : (
          <ul className="review-list">
            {reviews.data.map((r) => (
              <ReviewItem key={r.id} review={r} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function ReviewItem({ review }: { review: Review }) {
  return (
    <li className="review">
      <div className="review-head">
        <strong>{review.author.username}</strong>
        <Stars rating={review.rating} />
        <span className="muted-xs">
          {new Date(review.createdAt).toLocaleDateString()}
        </span>
      </div>
      {/* [VULN:R2] (T06) Stored XSS. Review bodies are rendered as raw HTML, so a review
          containing markup/script runs in the browser of everyone who views the product.
          Phase 3 renders the body as text: <p>{review.body}</p> */}
      <p
        className="review-body"
        dangerouslySetInnerHTML={{ __html: review.body }}
      />
    </li>
  )
}

function ReviewForm({
  productId,
  existing,
  onSaved,
}: {
  productId: string
  existing: Review | null
  onSaved: () => void
}) {
  const [rating, setRating] = useState(existing?.rating ?? 5)
  const [body, setBody] = useState(existing?.body ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setRating(existing?.rating ?? 5)
    setBody(existing?.body ?? '')
  }, [existing])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (existing) {
        await catalogApi.updateMyReview(productId, { rating, body })
      } else {
        await catalogApi.createReview(productId, { rating, body })
      }
      onSaved()
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : 'Could not save review.',
      )
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await catalogApi.deleteMyReview(productId)
      setBody('')
      setRating(5)
      onSaved()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={existing ? 'Edit your review' : 'Write a review'}>
      <form className="form" onSubmit={submit}>
        <Alert kind="error">{error}</Alert>
        <Select
          label="Rating"
          value={rating}
          onChange={(e) => setRating(Number(e.target.value))}
        >
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n} star{n > 1 ? 's' : ''}
            </option>
          ))}
        </Select>
        <Textarea
          label="Your review"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          required
        />
        <div className="row">
          <Button type="submit" disabled={busy}>
            {existing ? 'Update review' : 'Submit review'}
          </Button>
          {existing && (
            <Button
              type="button"
              variant="danger"
              disabled={busy}
              onClick={remove}
            >
              Delete
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}

function AddToCart({
  productId,
  inStock,
}: {
  productId: string
  inStock: boolean
}) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState('')

  if (!user) {
    return (
      <Button
        onClick={() =>
          navigate(
            '/login?returnTo=' +
              encodeURIComponent(window.location.pathname),
          )
        }
      >
        Log in to buy
      </Button>
    )
  }
  if (user.role !== 'CUSTOMER') {
    return <p className="field-hint">Switch to a customer account to shop.</p>
  }

  const add = async () => {
    setError('')
    setBusy(true)
    try {
      await commerceApi.setCartItem(productId, 1)
      setAdded(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="form">
      <Alert kind="error">{error}</Alert>
      <div className="row">
        <Button onClick={add} disabled={busy || !inStock}>
          {!inStock ? 'Sold out' : busy ? 'Adding…' : 'Add to cart'}
        </Button>
        {added && (
          <Button variant="ghost" onClick={() => navigate('/cart')}>
            Go to cart →
          </Button>
        )}
      </div>
    </div>
  )
}
