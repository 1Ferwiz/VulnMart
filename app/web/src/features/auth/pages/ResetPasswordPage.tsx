import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi, ApiRequestError } from '../../../lib/api'
import { Alert, Button, Card, Field } from '../../../components/ui'

export function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  // The email link targets /reset-password#token=... — read the fragment, keep the
  // token in memory, then remove it from the URL so it does not linger in history.
  useEffect(() => {
    const fragment = window.location.hash.replace(/^#/, '')
    const value = new URLSearchParams(fragment).get('token')
    if (value) {
      setToken(value)
      history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!token) {
      setError('This reset link is missing its token. Request a new one.')
      return
    }
    if (newPassword !== confirm) {
      setError('The two passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await authApi.resetPassword({ token, newPassword })
      navigate('/login?reset=1')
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
      <h1 className="auth-heading">Choose a new password</h1>
      <p className="auth-sub">Set a new password for your VulnMart account.</p>
      <Card>
        <form onSubmit={onSubmit} className="form">
          <Alert kind="error">{error}</Alert>
          {!token && (
            <Alert kind="info">
              Open this page from the link in your reset email.
            </Alert>
          )}
          <Field
            label="New password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            hint="12–128 characters"
            autoComplete="new-password"
            required
          />
          <Field
            label="Confirm new password"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            required
          />
          <Button type="submit" className="btn-block" disabled={busy || !token}>
            {busy ? 'Updating…' : 'Reset password'}
          </Button>
        </form>
      </Card>
      <p className="aside">
        <Link to="/login">Back to log in</Link>
      </p>
    </div>
  )
}
