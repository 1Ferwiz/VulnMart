import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  catalogApi,
  type Category,
  type Product,
  type ProductQuery,
} from '../../lib/catalog'
import { errorMessage, type Pagination as PageInfo } from '../../lib/http'
import { Alert, Button, Pagination, Spinner, Stars } from '../../components/ui'

const SORTS: { value: string; label: string }[] = [
  { value: 'createdAt:desc', label: 'Newest' },
  { value: 'price:asc', label: 'Price: low to high' },
  { value: 'price:desc', label: 'Price: high to low' },
  { value: 'rating:desc', label: 'Top rated' },
  { value: 'name:asc', label: 'Name A–Z' },
]

function ProductCard({ product }: { product: Product }) {
  const initial = (product.name?.[0] ?? '?').toUpperCase()
  return (
    <Link to={`/products/${product.id}`} className="product">
      <div className="product-thumb">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" />
        ) : (
          <span className="thumb-initial">{initial}</span>
        )}
      </div>
      <div className="product-body">
        <span className="product-cat">{product.category.name ?? 'Uncategorized'}</span>
        <span className="product-name">{product.name}</span>
        <div className="product-rating">
          {product.reviewCount > 0 ? (
            <>
              <Stars rating={product.averageRating ?? 0} />{' '}
              <span>({product.reviewCount})</span>
            </>
          ) : (
            <span className="muted-xs">No reviews yet</span>
          )}
        </div>
        <div className="product-foot">
          <span className="product-price">${product.price}</span>
          {product.stock > 0 ? (
            <span className="stock-ok">In stock</span>
          ) : (
            <span className="stock-out">Sold out</span>
          )}
        </div>
      </div>
    </Link>
  )
}

export function ProductsPage() {
  const [params, setParams] = useSearchParams()
  const [products, setProducts] = useState<Product[]>([])
  const [pagination, setPagination] = useState<PageInfo | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [term, setTerm] = useState(params.get('search') ?? '')

  const search = params.get('search') ?? ''
  const categoryId = params.get('categoryId') ?? ''
  const sort = params.get('sort') ?? 'createdAt:desc'
  const page = Number(params.get('page') ?? '1')

  useEffect(() => {
    catalogApi
      .listCategories()
      .then((res) => setCategories(res.data))
      .catch(() => setCategories([]))
  }, [])

  useEffect(() => {
    setLoading(true)
    setError('')
    const [sortBy, sortOrder] = sort.split(':') as [
      ProductQuery['sortBy'],
      ProductQuery['sortOrder'],
    ]
    catalogApi
      .listProducts({
        search: search || undefined,
        categoryId: categoryId || undefined,
        sortBy,
        sortOrder,
        page,
        limit: 12,
      })
      .then((res) => {
        setProducts(res.data)
        setPagination(res.pagination)
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }, [search, categoryId, sort, page])

  const update = (next: Record<string, string>) => {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value)
      else merged.delete(key)
    }
    if (!('page' in next)) merged.set('page', '1')
    setParams(merged)
  }

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    update({ search: term })
  }

  return (
    <>
      <section className="hero">
        <h1>Everything you need, from sellers you can trust.</h1>
        <p>
          Browse thousands of products across every category — with fast checkout
          and a secure wallet.
        </p>
        <form className="hero-search" onSubmit={onSearch}>
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search products…"
            aria-label="Search products"
          />
          <Button variant="light" type="submit">
            Search
          </Button>
        </form>
      </section>

      <div className="chips">
        <button
          type="button"
          className={`chip ${!categoryId ? 'chip-on' : ''}`}
          onClick={() => update({ categoryId: '' })}
        >
          All
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`chip ${categoryId === c.id ? 'chip-on' : ''}`}
            onClick={() => update({ categoryId: c.id })}
          >
            {c.name}
          </button>
        ))}
      </div>

      <div className="section-head">
        {search ? (
          // [VULN:E8] (T06) Reflected XSS. The search term is echoed back into the page
          // as raw HTML instead of a text node, so a query such as
          //   <img src=x onerror=alert(document.cookie)>
          // executes when results render. Phase 3 renders the term as plain text
          // (e.g. {`Results for "${search}"`}).
          <h2
            dangerouslySetInnerHTML={{ __html: `Results for "${search}"` }}
          />
        ) : (
          <h2>Featured products</h2>
        )}
        <select
          className="field-input compact"
          value={sort}
          onChange={(e) => update({ sort: e.target.value })}
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <Alert kind="error">{error}</Alert>
      {loading ? (
        <Spinner />
      ) : products.length === 0 ? (
        <p className="muted">No products found.</p>
      ) : (
        <>
          <div className="product-grid">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
          {pagination && (
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              onPage={(p) => update({ page: String(p) })}
            />
          )}
        </>
      )}
    </>
  )
}
