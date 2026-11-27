import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './features/auth/AuthContext'
import { RequireAuth } from './features/auth/RequireAuth'
import { Layout } from './components/Layout'
import { ProductsPage } from './features/catalog/ProductsPage'
import { ProductDetailPage } from './features/catalog/ProductDetailPage'
import { LoginPage } from './features/auth/pages/LoginPage'
import { RegisterPage } from './features/auth/pages/RegisterPage'
import { ForgotPasswordPage } from './features/auth/pages/ForgotPasswordPage'
import { ResetPasswordPage } from './features/auth/pages/ResetPasswordPage'
import { AccountPage } from './features/auth/pages/AccountPage'
import { SellerProductsPage } from './features/seller/SellerProductsPage'
import { CartPage } from './features/commerce/CartPage'
import { OrdersPage } from './features/commerce/OrdersPage'
import { OrderDetailPage } from './features/commerce/OrderDetailPage'
import { WalletPage } from './features/commerce/WalletPage'
import { FilesPage } from './features/files/FilesPage'
import { AdminLayout } from './features/admin/AdminLayout'
import { AdminDashboardPage } from './features/admin/AdminDashboardPage'
import { AdminUsersPage } from './features/admin/AdminUsersPage'
import { AdminAuditPage } from './features/admin/AdminAuditPage'
import { AdminSettingsPage } from './features/admin/AdminSettingsPage'

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<ProductsPage />} />
            <Route path="products/:id" element={<ProductDetailPage />} />

            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="forgot-password" element={<ForgotPasswordPage />} />
            <Route path="reset-password" element={<ResetPasswordPage />} />

            <Route
              path="account"
              element={
                <RequireAuth>
                  <AccountPage />
                </RequireAuth>
              }
            />

            <Route
              path="cart"
              element={
                <RequireAuth roles={['CUSTOMER']}>
                  <CartPage />
                </RequireAuth>
              }
            />
            <Route
              path="orders"
              element={
                <RequireAuth roles={['CUSTOMER']}>
                  <OrdersPage />
                </RequireAuth>
              }
            />
            <Route
              path="orders/:id"
              element={
                <RequireAuth>
                  <OrderDetailPage />
                </RequireAuth>
              }
            />
            <Route
              path="wallet"
              element={
                <RequireAuth>
                  <WalletPage />
                </RequireAuth>
              }
            />

            <Route
              path="files"
              element={
                <RequireAuth>
                  <FilesPage />
                </RequireAuth>
              }
            />

            <Route
              path="seller/products"
              element={
                <RequireAuth roles={['SELLER']}>
                  <SellerProductsPage />
                </RequireAuth>
              }
            />

            <Route
              path="admin"
              element={
                <RequireAuth roles={['ADMIN']}>
                  <AdminLayout />
                </RequireAuth>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="audit" element={<AdminAuditPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
