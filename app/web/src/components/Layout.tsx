import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthContext'
import { authApi } from '../lib/api'
import { Button } from './ui'

const YEAR = new Date().getFullYear()

export function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const onLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark">V</span>
          Vuln<span>Mart</span>
        </Link>
        <span className="spacer" />
        <nav className="nav">
          <NavLink to="/" end className="nav-link">
            Shop
          </NavLink>
          {user ? (
            <>
              {user.role === 'CUSTOMER' && (
                <>
                  <NavLink to="/orders" className="nav-link">
                    Orders
                  </NavLink>
                  <NavLink to="/wallet" className="nav-link">
                    Wallet
                  </NavLink>
                  <NavLink to="/cart" className="nav-link">
                    Cart
                  </NavLink>
                </>
              )}
              {user.role === 'SELLER' && (
                <NavLink to="/seller/products" className="nav-link">
                  Sell
                </NavLink>
              )}
              {user.role === 'ADMIN' && (
                <NavLink to="/admin" className="nav-link">
                  Admin
                </NavLink>
              )}
              <NavLink to="/files" className="nav-link">
                Files
              </NavLink>
              <NavLink to="/account" className="nav-link">
                Account
              </NavLink>
              <Link to="/account" className="who">
                <img
                  className="avatar-chip"
                  src={authApi.avatarUrl()}
                  alt=""
                  onError={(e) => {
                    ;(e.target as HTMLImageElement).style.visibility = 'hidden'
                  }}
                />
                {user.username}
              </Link>
              <Button variant="ghost" className="btn-sm" onClick={onLogout}>
                Log out
              </Button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="nav-link">
                Log in
              </NavLink>
              <Link to="/register">
                <Button className="btn-sm">Sign up</Button>
              </Link>
            </>
          )}
        </nav>
      </header>
      <main className="content">
        <Outlet />
      </main>
      <footer className="footnote">
        © {YEAR} VulnMart — a multi-vendor marketplace. ·{' '}
        <a href="/api/docs" target="_blank" rel="noreferrer">
          API docs
        </a>
      </footer>
    </div>
  )
}
