import { useEffect, useRef, useState, type FormEvent } from 'react'
import { filesApi, type StoredFile } from '../../lib/files'
import { errorMessage } from '../../lib/http'
import { useAuth } from '../auth/AuthContext'
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Pagination,
  Spinner,
} from '../../components/ui'

function humanSize(bytes: string): string {
  const n = Number(bytes)
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function FilesPage() {
  const { user } = useAuth()
  const [files, setFiles] = useState<StoredFile[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = (p = page) => {
    setLoading(true)
    setError('')
    filesApi
      .list(p)
      .then((res) => {
        setFiles(res.data)
        setTotalPages(res.pagination.totalPages)
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(() => load(page), [page])

  const refresh = () => {
    if (page === 1) load(1)
    else setPage(1)
  }

  const remove = async (id: string) => {
    setError('')
    try {
      await filesApi.remove(id)
      setNotice('File deleted.')
      load()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <h1 className="page-title">File manager</h1>
      <div className="files-grid">
        <UploadCard onDone={refresh} onNotice={setNotice} onError={setError} />
        <FetchCard onDone={refresh} onNotice={setNotice} onError={setError} />
        {user?.role === 'SELLER' && (
          <ImportExportCard onNotice={setNotice} onError={setError} />
        )}
      </div>

      <Alert kind="error">{error}</Alert>
      <Alert kind="success">{notice}</Alert>

      <Card title="Your files">
        {loading ? (
          <Spinner />
        ) : files.length === 0 ? (
          <p className="muted">You haven't uploaded any files yet.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Size</th>
                    <th>Visibility</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {files.map((f) => (
                    <tr key={f.id}>
                      <td>{f.originalName}</td>
                      <td className="muted-xs">{f.mimeType}</td>
                      <td>{humanSize(f.sizeBytes)}</td>
                      <td>
                        {f.isPublic ? (
                          <Badge tone="amber">Public</Badge>
                        ) : (
                          <Badge tone="neutral">Private</Badge>
                        )}
                      </td>
                      <td className="row-actions">
                        <a
                          href={filesApi.downloadUrl(f.id)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Button variant="ghost" className="btn-sm">
                            Open
                          </Button>
                        </a>
                        <Button
                          variant="ghost"
                          className="btn-sm"
                          onClick={() => remove(f.id)}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  )
}

interface CardProps {
  onDone: () => void
  onNotice: (msg: string) => void
  onError: (msg: string) => void
}

function UploadCard({ onDone, onNotice, onError }: CardProps) {
  const ref = useRef<HTMLInputElement>(null)
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const file = ref.current?.files?.[0]
    if (!file) return
    onError('')
    setBusy(true)
    try {
      const saved = await filesApi.upload(file, isPublic)
      onNotice(`Uploaded "${saved.originalName}".`)
      if (ref.current) ref.current.value = ''
      onDone()
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Upload a file">
      <form className="form" onSubmit={submit}>
        <input ref={ref} type="file" className="file-input" required />
        <label className="checkbox">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          Make public
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? 'Uploading…' : 'Upload'}
        </Button>
      </form>
    </Card>
  )
}

function FetchCard({ onDone, onNotice, onError }: CardProps) {
  const [url, setUrl] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    onError('')
    setBusy(true)
    try {
      const saved = await filesApi.fetchRemote(url.trim(), isPublic)
      onNotice(`Fetched "${saved.originalName}".`)
      setUrl('')
      onDone()
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Fetch from URL">
      <form className="form" onSubmit={submit}>
        <Field
          label="Source URL"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/image.png"
          required
        />
        <label className="checkbox">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
          />
          Make public
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? 'Fetching…' : 'Fetch'}
        </Button>
      </form>
    </Card>
  )
}

function ImportExportCard({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void
  onError: (msg: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const importXml = async (e: FormEvent) => {
    e.preventDefault()
    const file = ref.current?.files?.[0]
    if (!file) return
    onError('')
    setBusy(true)
    try {
      const res = await filesApi.importProducts(file)
      onNotice(`Imported ${res.imported} product(s).`)
      if (ref.current) ref.current.value = ''
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Import / export products">
      <form className="form" onSubmit={importXml}>
        <p className="field-hint">Import a product catalog from an XML file.</p>
        <input
          ref={ref}
          type="file"
          accept=".xml,text/xml,application/xml"
          className="file-input"
          required
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'Importing…' : 'Import XML'}
        </Button>
        <a href={filesApi.exportUrl()} download="products.csv">
          <Button type="button" variant="ghost">
            Export products (CSV)
          </Button>
        </a>
      </form>
    </Card>
  )
}
