import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi, ApiRequestError } from '../../../lib/api'
import { Alert, Button, Card, Field } from '../../../components/ui'

export function RegisterPage() {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await authApi.register({ username, email, password })
      navigate('/login?registered=1')
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Could not reach the server.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="narrow auth-wrap">
      <div className="auth-logo">V</div>
      <h1 className="auth-heading">Create your account</h1>
      <p className="auth-sub">Join VulnMart to shop, sell and manage your wallet.</p>
      <Card>
        <form onSubmit={onSubmit} className="form">
          <Alert kind="error">{error}</Alert>
          <Field
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            hint="3–30 letters, digits or underscores"
            autoComplete="username"
            required
          />
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <Field
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint="12–128 characters"
            autoComplete="new-password"
            required
          />
          <Button type="submit" className="btn-block" disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </Button>
        </form>
      </Card>
      <p className="aside">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </div>
  )
}
