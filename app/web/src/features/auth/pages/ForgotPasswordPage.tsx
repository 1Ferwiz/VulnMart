import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { authApi, ApiRequestError } from '../../../lib/api'
import { Alert, Button, Card, Field } from '../../../components/ui'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const res = await authApi.forgotPassword(email)
      setMessage(res.message)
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
      <h1 className="auth-heading">Reset your password</h1>
      <p className="auth-sub">
        Enter your email and we'll send you a link to reset your password.
      </p>
      <Card>
        <form onSubmit={onSubmit} className="form">
          <Alert kind="error">{error}</Alert>
          <Alert kind="success">{message}</Alert>
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <Button type="submit" className="btn-block" disabled={busy}>
            {busy ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      </Card>
      <p className="aside">
        <Link to="/login">Back to log in</Link>
      </p>
    </div>
  )
}
