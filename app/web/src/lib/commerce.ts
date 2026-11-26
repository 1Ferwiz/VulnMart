// Typed client for the Module D Transactions API. See docs/module-d-api.md.
import { apiRequest, jsonBody, queryString, type Paginated } from './http'

export type OrderStatus =
  | 'PENDING'
  | 'PAID'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'

export interface CartItem {
  productId: string
  name: string
  imageUrl: string | null
  unitPrice: string
  quantity: number
  stock: number
  available: boolean
  lineSubtotal: string
}

export interface Cart {
  id: string
  items: CartItem[]
  subtotal: string
}

export interface OrderSummary {
  id: string
  status: OrderStatus
  subtotal: string
  discountTotal: string
  total: string
  currency: string
  createdAt: string
  updatedAt: string
  paidAt: string | null
}

export interface OrderItem {
  id: string
  productId: string
  productName: string
  quantity: number
  unitPrice: string
  lineTotal: string
}

export interface OrderDetail extends OrderSummary {
  items: OrderItem[]
  coupon: { code: string } | null
}

export interface WalletTxn {
  id: string
  type: 'CREDIT' | 'DEBIT' | 'TRANSFER_IN' | 'TRANSFER_OUT'
  amount: string
  description: string | null
  referenceId: string | null
  createdAt: string
}

export interface Wallet {
  id: string
  balance: string
  currency: string
  transactions: Paginated<WalletTxn>
}

export interface TransferResult {
  referenceId: string
  amount: string
  currency: string
  balance: string
}

export const commerceApi = {
  // Cart
  getCart: () => apiRequest<Cart>('/cart'),
  setCartItem: (productId: string, quantity: number) =>
    apiRequest<Cart>(`/cart/items/${productId}`, jsonBody({ quantity }, 'PUT')),
  removeCartItem: (productId: string) =>
    apiRequest<void>(`/cart/items/${productId}`, { method: 'DELETE' }),

  // Checkout
  checkout: (couponCode?: string) =>
    apiRequest<OrderDetail>(
      '/checkout',
      jsonBody(couponCode ? { couponCode } : {}),
    ),

  // Orders
  listOrders: (page = 1, limit = 10) =>
    apiRequest<Paginated<OrderSummary>>(
      `/orders${queryString({ page, limit })}`,
    ),
  getOrder: (id: string) => apiRequest<OrderDetail>(`/orders/${id}`),
  invoiceUrl: (id: string) => `/api/v1/orders/${id}/invoice`,

  // Wallet
  getWallet: (page = 1, limit = 10) =>
    apiRequest<Wallet>(`/wallet${queryString({ page, limit })}`),
  transfer: (recipientUsername: string, amount: string) =>
    apiRequest<TransferResult>(
      '/wallet/transfer',
      jsonBody({ recipientUsername, amount }),
    ),
}
