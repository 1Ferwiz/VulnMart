import { useEffect, useState } from 'react'
import { adminApi, type SiteSetting } from '../../lib/admin'
import { errorMessage } from '../../lib/http'
import { Alert, Button, Card, Field, Spinner } from '../../components/ui'

export function AdminSettingsPage() {
  const [settings, setSettings] = useState<SiteSetting[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = () => {
    setLoading(true)
    adminApi
      .listSettings()
      .then((res) => setSettings(res.data))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const save = async (key: string, value: Record<string, unknown>) => {
    setError('')
    setNotice('')
    try {
      await adminApi.updateSetting(key, value)
      setNotice('Setting saved.')
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  if (loading) return <Spinner />

  return (
    <div className="stack">
      <Alert kind="error">{error}</Alert>
      <Alert kind="success">{notice}</Alert>
      <div className="grid">
        {settings.map((s) => (
          <SettingCard key={s.key} setting={s} onSave={save} />
        ))}
      </div>
    </div>
  )
}

function SettingCard({
  setting,
  onSave,
}: {
  setting: SiteSetting
  onSave: (key: string, value: Record<string, unknown>) => void
}) {
  const [value, setValue] = useState<Record<string, unknown>>(setting.value)

  useEffect(() => setValue(setting.value), [setting])

  const title = setting.key
    .replace(/\./g, ' · ')
    .replace(/\b\w/g, (c) => c.toUpperCase())

  const field = (k: string, label: string) => (
    <Field
      key={k}
      label={label}
      value={String(value[k] ?? '')}
      disabled={!setting.editable}
      onChange={(e) => setValue({ ...value, [k]: e.target.value })}
    />
  )

  const toggle = (k: string, label: string) => (
    <label className="checkbox" key={k}>
      <input
        type="checkbox"
        checked={Boolean(value[k])}
        disabled={!setting.editable}
        onChange={(e) => setValue({ ...value, [k]: e.target.checked })}
      />
      {label}
    </label>
  )

  return (
    <Card title={title}>
      <div className="form">
        {setting.description && <p className="muted">{setting.description}</p>}
        {setting.key === 'marketplace.branding' && (
          <>
            {field('name', 'Marketplace name')}
            {field('tagline', 'Tagline')}
          </>
        )}
        {setting.key === 'registration.policy' &&
          toggle('enabled', 'Allow new registrations')}
        {setting.key === 'maintenance.mode' &&
          toggle('enabled', 'Maintenance mode')}
        {setting.key === 'commerce.currency' && (
          <>
            {field('code', 'Currency code')}
            {field('symbol', 'Symbol')}
          </>
        )}
        {setting.editable ? (
          <Button onClick={() => onSave(setting.key, value)}>Save</Button>
        ) : (
          <span className="field-hint">Read-only</span>
        )}
      </div>
    </Card>
  )
}
