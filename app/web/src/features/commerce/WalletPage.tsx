import { useEffect, useState, type FormEvent } from 'react'
import { commerceApi, type Wallet, type WalletTxn } from '../../lib/commerce'
import { errorMessage } from '../../lib/http'
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Pagination,
  Spinner,
} from '../../components/ui'

const TXN_LABEL: Record<WalletTxn['type'], string> = {
  CREDIT: 'Credit',
  DEBIT: 'Payment',
  TRANSFER_IN: 'Received',
  TRANSFER_OUT: 'Sent',
}

export function WalletPage() {
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = (p = page) => {
    setLoading(true)
    commerceApi
      .getWallet(p)
      .then(setWallet)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(() => load(page), [page])

  if (loading && !wallet) return <Spinner />

  const txns = wallet?.transactions

  return (
    <>
      <h1 className="page-title">Wallet</h1>
      <Alert kind="error">{error}</Alert>
      <div className="wallet-layout">
        <div className="stack">
          <Card>
            <div className="balance">
              <span className="balance-label">Available balance</span>
              <span className="balance-value">
                {wallet?.currency} {wallet?.balance}
              </span>
            </div>
          </Card>
          <TransferForm onDone={() => load(1)} onError={setError} />
        </div>

        <Card title="Transaction history">
          {!txns || txns.data.length === 0 ? (
            <p className="muted">No transactions yet.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Description</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {txns.data.map((t) => {
                      const incoming =
                        t.type === 'CREDIT' || t.type === 'TRANSFER_IN'
                      return (
                        <tr key={t.id}>
                          <td>
                            <Badge tone={incoming ? 'green' : 'neutral'}>
                              {TXN_LABEL[t.type]}
                            </Badge>
                          </td>
                          <td className={incoming ? 'amount-in' : 'amount-out'}>
                            {incoming ? '+' : '−'}
                            {wallet?.currency} {t.amount}
                          </td>
                          <td>{t.description ?? '—'}</td>
                          <td>{new Date(t.createdAt).toLocaleDateString()}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={txns.pagination.page}
                totalPages={txns.pagination.totalPages}
                onPage={setPage}
              />
            </>
          )}
        </Card>
      </div>
    </>
  )
}

function TransferForm({
  onDone,
  onError,
}: {
  onDone: () => void
  onError: (msg: string) => void
}) {
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    onError('')
    setNotice('')
    setBusy(true)
    try {
      const res = await commerceApi.transfer(recipient.trim(), amount.trim())
      setNotice(`Sent. New balance: ${res.currency} ${res.balance}.`)
      setRecipient('')
      setAmount('')
      onDone()
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Send money">
      <form className="form" onSubmit={submit}>
        <Alert kind="success">{notice}</Alert>
        <Field
          label="Recipient username"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          required
        />
        <Field
          label="Amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          inputMode="decimal"
          required
        />
        <Button type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Send transfer'}
        </Button>
      </form>
    </Card>
  )
}
