import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Button } from '../../components/ui'

const CATEGORIES = [
  'All',
  'Electronics',
  'Home & Kitchen',
  'Fashion',
  'Sports',
  'Books',
  'Beauty',
]

interface Product {
  id: number
  name: string
  category: string
  price: number
  rating: number
  reviews: number
  emoji: string
  tint: string
}

const PRODUCTS: Product[] = [
  { id: 1, name: 'Aurora Wireless Headphones', category: 'Electronics', price: 129.0, rating: 5, reviews: 214, emoji: '🎧', tint: '#eef2ff' },
  { id: 2, name: 'Ceramic Pour-Over Coffee Set', category: 'Home & Kitchen', price: 42.5, rating: 4, reviews: 88, emoji: '☕', tint: '#fef3c7' },
  { id: 3, name: 'Trailblazer Running Shoes', category: 'Sports', price: 89.99, rating: 5, reviews: 156, emoji: '👟', tint: '#ecfeff' },
  { id: 4, name: 'Linen Weekend Backpack', category: 'Fashion', price: 64.0, rating: 4, reviews: 61, emoji: '🎒', tint: '#f0fdf4' },
  { id: 5, name: 'Smart Desk Lamp', category: 'Home & Kitchen', price: 38.0, rating: 4, reviews: 123, emoji: '💡', tint: '#fff7ed' },
  { id: 6, name: 'Mechanical Keyboard K2', category: 'Electronics', price: 109.0, rating: 5, reviews: 309, emoji: '⌨️', tint: '#f5f3ff' },
  { id: 7, name: 'Botanical Skincare Kit', category: 'Beauty', price: 54.0, rating: 4, reviews: 47, emoji: '🧴', tint: '#fdf2f8' },
  { id: 8, name: 'The Pragmatic Reader (Boxset)', category: 'Books', price: 27.0, rating: 5, reviews: 198, emoji: '📚', tint: '#eff6ff' },
]

function Stars({ rating }: { rating: number }) {
  return (
    <div className="product-rating">
      {'★'.repeat(rating)}
      {'☆'.repeat(5 - rating)}
    </div>
  )
}

export function HomePage() {
  const { user } = useAuth()

  return (
    <>
      <section className="hero">
        <h1>Everything you need, from sellers you can trust.</h1>
        <p>
          Discover thousands of products across electronics, home, fashion and more —
          with fast checkout and a secure wallet.
        </p>
        {user ? (
          <Link to="/account">
            <Button variant="light">Go to your account</Button>
          </Link>
        ) : (
          <Link to="/register">
            <Button variant="light">Create your account</Button>
          </Link>
        )}
      </section>

      <div className="chips">
        {CATEGORIES.map((c) => (
          <button key={c} className="chip" type="button">
            {c}
          </button>
        ))}
      </div>

      <div className="section-head">
        <h2>Featured products</h2>
        <Link to="/">View all</Link>
      </div>

      <div className="product-grid">
        {PRODUCTS.map((p) => (
          <article className="product" key={p.id}>
            <div className="product-thumb" style={{ background: p.tint }}>
              <span>{p.emoji}</span>
            </div>
            <div className="product-body">
              <span className="product-cat">{p.category}</span>
              <span className="product-name">{p.name}</span>
              <Stars rating={p.rating} />
              <div className="product-foot">
                <span className="product-price">${p.price.toFixed(2)}</span>
                <Button className="btn-sm" type="button">
                  Add
                </Button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  )
}
