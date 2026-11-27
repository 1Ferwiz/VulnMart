import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  catalogApi,
  type Category,
  type OwnedProduct,
  type ProductWrite,
} from '../../lib/catalog'
import { errorMessage } from '../../lib/http'
import { filesApi } from '../../lib/files'
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Select,
  Spinner,
  Textarea,
} from '../../components/ui'

const EMPTY: ProductWrite = {
  name: '',
  description: '',
  price: '',
  stock: 0,
  categoryId: '',
  isActive: true,
}

export function SellerProductsPage() {
  const [products, setProducts] = useState<OwnedProduct[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<OwnedProduct | null>(null)
  const [showForm, setShowForm] = useState(false)

  const categoryName = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  )

  const load = () => {
    setLoading(true)
    catalogApi
      .listOwned({ limit: 50, sortBy: 'createdAt', sortOrder: 'desc' })
      .then((res) => setProducts(res.data))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    catalogApi
      .listCategories()
      .then((res) => setCategories(res.data))
      .catch(() => setCategories([]))
  }, [])

  const startCreate = () => {
    setEditing(null)
    setShowForm(true)
  }
  const startEdit = (p: OwnedProduct) => {
    setEditing(p)
    setShowForm(true)
  }
  const closed = () => {
    setShowForm(false)
    setEditing(null)
    load()
  }

  return (
    <>
      <div className="section-head">
        <h1 className="page-title" style={{ margin: 0 }}>
          My products
        </h1>
        {!showForm && <Button onClick={startCreate}>+ New product</Button>}
      </div>

      <Alert kind="error">{error}</Alert>

      {showForm && (
        <ProductForm
          categories={categories}
          product={editing}
          onDone={closed}
          onCancel={() => setShowForm(false)}
        />
      )}

      {loading ? (
        <Spinner />
      ) : products.length === 0 ? (
        <p className="muted">You have no products yet. Create your first one.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{categoryName.get(p.categoryId) ?? '—'}</td>
                  <td>${p.price}</td>
                  <td>{p.stock}</td>
                  <td>
                    {p.isActive ? (
                      <Badge tone="green">Active</Badge>
                    ) : (
                      <Badge tone="neutral">Inactive</Badge>
                    )}
                  </td>
                  <td className="row-actions">
                    <Button
                      variant="ghost"
                      className="btn-sm"
                      onClick={() => startEdit(p)}
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function ProductForm({
  categories,
  product,
  onDone,
  onCancel,
}: {
  categories: Category[]
  product: OwnedProduct | null
  onDone: () => void
  onCancel: () => void
}) {
  const [form, setForm] = useState<ProductWrite>(
    product
      ? {
          name: product.name,
          description: product.description,
          price: product.price,
          stock: product.stock,
          categoryId: product.categoryId,
          imageUrl: product.imageUrl,
          isActive: product.isActive,
        }
      : EMPTY,
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [imgBusy, setImgBusy] = useState(false)

  const onImage = async (file: File) => {
    setError('')
    setImgBusy(true)
    try {
      // Upload as a public image; the returned path is a valid product imageUrl.
      const saved = await filesApi.upload(file, true)
      set({ imageUrl: saved.url })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setImgBusy(false)
    }
  }

  const set = (patch: Partial<ProductWrite>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (product) {
        await catalogApi.updateProduct(product.id, form)
      } else {
        await catalogApi.createProduct(form)
      }
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const archive = async () => {
    if (!product) return
    setBusy(true)
    try {
      await catalogApi.deleteProduct(product.id)
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={product ? 'Edit product' : 'New product'}>
      <form className="form" onSubmit={submit}>
        <Alert kind="error">{error}</Alert>
        <Field
          label="Name"
          value={form.name ?? ''}
          onChange={(e) => set({ name: e.target.value })}
          maxLength={150}
          required
        />
        <Textarea
          label="Description"
          value={form.description ?? ''}
          onChange={(e) => set({ description: e.target.value })}
          maxLength={5000}
          required
        />
        <div className="form-row">
          <Field
            label="Price"
            value={form.price ?? ''}
            onChange={(e) => set({ price: e.target.value })}
            placeholder="0.00"
            required
          />
          <Field
            label="Stock"
            type="number"
            min={0}
            value={form.stock ?? 0}
            onChange={(e) => set({ stock: Number(e.target.value) })}
          />
        </div>
        <Select
          label="Category"
          value={form.categoryId ?? ''}
          onChange={(e) => set({ categoryId: e.target.value })}
          required
        >
          <option value="" disabled>
            Choose a category…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <div className="field">
          <span className="field-label">Product image</span>
          <div className="avatar-row">
            {form.imageUrl ? (
              <img className="product-image-preview" src={form.imageUrl} alt="" />
            ) : (
              <span className="product-image-preview placeholder">No image</span>
            )}
            <div className="form" style={{ gap: '0.4rem' }}>
              <input
                type="file"
                className="file-input"
                accept="image/png,image/jpeg,image/webp"
                disabled={imgBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void onImage(f)
                }}
              />
              <span className="field-hint">
                {imgBusy ? 'Uploading…' : 'JPEG, PNG or WebP. Shown to shoppers.'}
              </span>
              {form.imageUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  className="btn-sm"
                  onClick={() => set({ imageUrl: null })}
                >
                  Remove image
                </Button>
              )}
            </div>
          </div>
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={form.isActive ?? true}
            onChange={(e) => set({ isActive: e.target.checked })}
          />
          Listed and visible to shoppers
        </label>
        <div className="row">
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : product ? 'Save changes' : 'Create product'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {product && (
            <Button
              type="button"
              variant="danger"
              onClick={archive}
              disabled={busy}
            >
              Archive
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}
