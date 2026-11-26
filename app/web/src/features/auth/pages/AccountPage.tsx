import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi, ApiRequestError, type PublicUser } from '../../../lib/api'
import { useAuth } from '../AuthContext'
import { Alert, Button, Card, Field } from '../../../components/ui'

export function AccountPage() {
  const { user, setUser, refresh } = useAuth()
  const navigate = useNavigate()

  if (!user) return null

  return (
    <>
      <h1 className="page-title">Your account</h1>
      <div className="grid">
        <ProfileCard user={user} onUpdated={(u) => setUser(u)} />
        <AvatarCard onUploaded={refresh} />
        <PasswordCard />
        <SessionsCard onDone={() => navigate('/login')} />
        <DangerCard onDeleted={() => navigate('/login')} />
      </div>
    </>
  )
}

function ProfileCard({
  user,
  onUpdated,
}: {
  user: PublicUser
  onUpdated: (u: PublicUser) => void
}) {
  const [username, setUsername] = useState(user.username)
  const [email, setEmail] = useState(user.email)
  const [currentPassword, setCurrentPassword] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const emailChanged = email !== user.email

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setMsg('')
    setBusy(true)
    try {
      const payload: {
        username?: string
        email?: string
        currentPassword?: string
      } = {}
      if (username !== user.username) payload.username = username
      if (email !== user.email) {
        payload.email = email
        payload.currentPassword = currentPassword
      }
      if (Object.keys(payload).length === 0) {
        setMsg('Nothing to update.')
        return
      }
      const { user: updated } = await authApi.updateProfile(payload)
      onUpdated(updated)
      setCurrentPassword('')
      setMsg('Profile updated.')
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Profile">
      <form onSubmit={onSubmit} className="form">
        <Alert kind="error">{error}</Alert>
        <Alert kind="success">{msg}</Alert>
        <Field
          label="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {emailChanged && (
          <Field
            label="Current password"
            hint="Required to change your email"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
          />
        )}
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </Button>
      </form>
    </Card>
  )
}

function AvatarCard({ onUploaded }: { onUploaded: () => Promise<void> }) {
  const [error, setError] = useState('')
  const [bust, setBust] = useState(0)
  const [busy, setBusy] = useState(false)

  const onFile = async (file: File) => {
    setError('')
    setBusy(true)
    try {
      await authApi.uploadAvatar(file)
      setBust(Date.now())
      await onUploaded()
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Upload failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Profile photo">
      <div className="avatar-row">
        <img
          className="avatar"
          src={`${authApi.avatarUrl()}${bust ? `?t=${bust}` : ''}`}
          alt="Your profile photo"
          onError={(e) => {
            ;(e.target as HTMLImageElement).style.visibility = 'hidden'
          }}
        />
        <div className="form">
          <Alert kind="error">{error}</Alert>
          <input
            className="file-input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onFile(f)
            }}
          />
          <p className="field-hint">PNG, JPEG or WebP, up to 2 MiB.</p>
        </div>
      </div>
    </Card>
  )
}

function PasswordCard() {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await authApi.changePassword({ currentPassword, newPassword })
      setUser(null)
      navigate('/login?password=changed')
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Change password">
      <form onSubmit={onSubmit} className="form">
        <Alert kind="error">{error}</Alert>
        <Field
          label="Current password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <Field
          label="New password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          hint="12–128 characters, different from the current one"
          autoComplete="new-password"
          required
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'Updating…' : 'Update password'}
        </Button>
      </form>
    </Card>
  )
}

function SessionsCard({ onDone }: { onDone: () => void }) {
  const { setUser } = useAuth()
  const [busy, setBusy] = useState(false)

  const onLogoutAll = async () => {
    setBusy(true)
    try {
      await authApi.logoutAll()
      setUser(null)
      onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Sessions">
      <p className="muted" style={{ marginTop: 0 }}>
        Sign out of every device where you're currently logged in.
      </p>
      <Button variant="ghost" onClick={onLogoutAll} disabled={busy}>
        {busy ? 'Working…' : 'Sign out everywhere'}
      </Button>
    </Card>
  )
}

function DangerCard({ onDeleted }: { onDeleted: () => void }) {
  const { setUser } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await authApi.deleteAccount(currentPassword)
      setUser(null)
      onDeleted()
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Request failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Delete account">
      <form onSubmit={onSubmit} className="form">
        <Alert kind="error">{error}</Alert>
        <p className="muted" style={{ marginTop: 0 }}>
          Permanently close your account. This can't be undone.
        </p>
        <Field
          label="Current password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <label className="checkbox">
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          I understand this cannot be undone.
        </label>
        <Button type="submit" variant="danger" disabled={busy || !confirm}>
          {busy ? 'Deleting…' : 'Delete my account'}
        </Button>
      </form>
    </Card>
  )
}
