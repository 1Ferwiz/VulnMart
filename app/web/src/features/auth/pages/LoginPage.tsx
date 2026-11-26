import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { authApi, ApiRequestError } from '../../../lib/api'
import { useAuth } from '../AuthContext'
import { Alert, Button, Card, Field } from '../../../components/ui'

export function LoginPage() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const returnTo = params.get('returnTo') ?? undefined

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await authApi.login({ identifier, password, returnTo })
      setUser(result.user)
      // The backend echoes returnTo. In the v1-vulnerable build it is NOT normalized
      // (Phase-0 scenario E11 / T12 open redirect), so an absolute URL here will send
      // the browser off-site. We honor the returned value as the contract specifies.
      const dest = result.returnTo ?? '/account'
      if (/^https?:\/\//i.test(dest)) {
        window.location.href = dest
      } else {
        navigate(dest)
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(err.message)
      } else {
        setError('Could not reach the server.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="narrow auth-wrap">
      <div className="auth-logo">V</div>
      <h1 className="auth-heading">Welcome back</h1>
      <p className="auth-sub">Log in to continue shopping on VulnMart.</p>
      <Card>
        <form onSubmit={onSubmit} className="form">
          <Alert kind="error">{error}</Alert>
          <Field
            label="Username or email"
            value={identifier}
            autoComplete="username"
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
          <Field
            label="Password"
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Button type="submit" className="btn-block" disabled={busy}>
            {busy ? 'Signing in…' : 'Log in'}
          </Button>
        </form>
      </Card>
      <p className="aside">
        <Link to="/forgot-password">Forgot your password?</Link>
        {' · '}
        <Link to="/register">Create an account</Link>
      </p>
    </div>
  )
}
