// Typed client for the Module C Catalog API. See docs/module-c-api.md.
import {
  apiRequest,
  jsonBody,
  queryString,
  type Paginated,
} from './http'

export interface Category {
  id: string
  name: string
  description: string | null
  productCount: number
}

export interface Product {
  id: string
  name: string
  description: string
  price: string
  stock: number
  isActive: boolean
  imageUrl: string | null
  createdAt: string
  updatedAt: string
  category: { id: string | null; name: string | null }
  seller: { id: string; username: string }
  averageRating: number | null
  reviewCount: number
}

// Seller-owned products expose categoryId/sellerId instead of nested objects.
export interface OwnedProduct extends Omit<Product, 'category' | 'seller'> {
  categoryId: string
  sellerId: string
}

export interface Review {
  id: string
  productId: string
  rating: number
  body: string
  createdAt: string
  updatedAt: string
  author: { id: string | null; username: string }
}

export interface ReviewList extends Paginated<Review> {
  summary: {
    averageRating: number | null
    reviewCount: number
    distribution: Record<'1' | '2' | '3' | '4' | '5', number>
  }
}

export interface ProductQuery {
  search?: string
  categoryId?: string
  sellerId?: string
  inStock?: 'true' | 'false'
  minPrice?: string
  maxPrice?: string
  minRating?: string
  sortBy?: 'createdAt' | 'name' | 'price' | 'rating'
  sortOrder?: 'asc' | 'desc'
  page?: number
  limit?: number
}

export interface ProductWrite {
  name?: string
  description?: string
  price?: string
  stock?: number
  categoryId?: string
  imageUrl?: string | null
  isActive?: boolean
}

export const catalogApi = {
  listProducts: (query: ProductQuery = {}) =>
    apiRequest<Paginated<Product>>(`/products${queryString({ ...query })}`),

  getProduct: (id: string) => apiRequest<Product>(`/products/${id}`),

  listCategories: () => apiRequest<{ data: Category[] }>(`/categories`),

  listReviews: (
    productId: string,
    query: { rating?: string; sortBy?: string; sortOrder?: string; page?: number } = {},
  ) =>
    apiRequest<ReviewList>(
      `/products/${productId}/reviews${queryString({ ...query })}`,
    ),

  createReview: (productId: string, data: { rating: number; body: string }) =>
    apiRequest<Review>(`/products/${productId}/reviews`, jsonBody(data)),

  updateMyReview: (
    productId: string,
    data: { rating?: number; body?: string },
  ) =>
    apiRequest<Review>(
      `/products/${productId}/reviews/me`,
      jsonBody(data, 'PATCH'),
    ),

  deleteMyReview: (productId: string) =>
    apiRequest<void>(`/products/${productId}/reviews/me`, { method: 'DELETE' }),

  // Seller product management.
  listOwned: (query: ProductQuery & { status?: 'ACTIVE' | 'INACTIVE' } = {}) =>
    apiRequest<Paginated<OwnedProduct>>(
      `/seller/products${queryString({ ...query })}`,
    ),

  getOwned: (id: string) => apiRequest<OwnedProduct>(`/seller/products/${id}`),

  createProduct: (data: ProductWrite) =>
    apiRequest<OwnedProduct>(`/seller/products`, jsonBody(data)),

  updateProduct: (id: string, data: ProductWrite) =>
    apiRequest<OwnedProduct>(`/seller/products/${id}`, jsonBody(data, 'PATCH')),

  deleteProduct: (id: string) =>
    apiRequest<void>(`/seller/products/${id}`, { method: 'DELETE' }),
}
