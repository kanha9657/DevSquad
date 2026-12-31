import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Banknote, Clock3, Landmark, Save, Send, ShieldCheck } from 'lucide-react'
import { withdrawals, worker } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import Chips from '../../components/ui/Chips'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import DataTable from '../../components/ui/DataTable'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import AnimatedNumber from '../../components/ui/AnimatedNumber'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { formatDate, formatDateTime, formatINR } from '../../utils/format'
import { ACCOUNT_NO, IFSC } from '../../utils/validators'

const TONE = { pending: 'warning', approved: 'success', rejected: 'danger' }
const PAGE = 8
const MAX_PER_REQUEST = 1000000
const cents = (n) => Math.round(Number(n) * 100)

/** Keeps digits and one dot, with at most two decimals. */
const cleanAmount = (v) => {
  let s = v.replace(/[^\d.]/g, '')
  const i = s.indexOf('.')
  if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replaceAll('.', '').slice(0, 2)
  return s.slice(0, 10)
}

/** Mirrors the backend rule: 1 <= amount <= 1,000,000 and not above the balance. */
const validateAmount = (s, balance) => {
  if (!s) return 'Enter the amount you want to withdraw'
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return 'Enter a valid amount, for example 500 or 500.50'
  if (cents(s) < 100) return 'The minimum withdrawal is ₹1'
  if (Number(s) > MAX_PER_REQUEST) return 'The maximum per request is ₹10,00,000'
  if (cents(s) > cents(balance)) return `You only have ${formatINR(balance)} available`
  return ''
}

const fromBalance = (balance, share) => {
  const v = Math.floor(balance * share * 100) / 100
  return v >= 1 ? String(v) : ''
}

export default function Withdrawals() {
  useTitle('Withdrawals')
  const { refresh } = useAuth()
  const { tick } = useNotifications()
  const sal = useQuery(() => worker.salary(), [tick])
  const bank = useQuery(() => withdrawals.getBank(), [])
  const hist = useQuery(() => withdrawals.history({ page: 1, limit: 50 }), [tick])

  const [amount, setAmount] = useState('')
  const [amountError, setAmountError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState('')
  const [editing, setEditing] = useState(false)
  const [bf, setBf] = useState({ bankName: '', accountNumber: '', ifscCode: '' })
  const [errs, setErrs] = useState({})
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(1)

  const balance = sal.data?.balance ?? 0
  const b = bank.data?.bankDetails
  const list = useMemo(() => hist.data?.withdrawals || [], [hist.data])
  const held = useMemo(() => list.filter((w) => w.status === 'pending').reduce((t, w) => t + w.amount, 0), [list])
  const filtered = useMemo(() => list.filter((w) => !filter || w.status === filter), [list, filter])
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const safePage = Math.min(page, totalPages)
  const rows = filtered.slice((safePage - 1) * PAGE, safePage * PAGE)
  const showForm = editing || (bank.data !== undefined && !b)
  const canRequest = !!b && cents(balance) >= 100

  const onAmount = (e) => { setAmount(cleanAmount(e.target.value)); setAmountError('') }
  const startRequest = (e) => {
    e.preventDefault()
    const msg = validateAmount(amount, balance)
    setAmountError(msg)
    if (!msg) setConfirm(true)
  }
  const sendRequest = async () => {
    setBusy('wd')
    try {
      await withdrawals.request(Number(amount))
      toast.success('Withdrawal requested. The amount is on hold until an admin decides.')
      setAmount('')
      setConfirm(false)
      sal.refetch(); hist.refetch(); refresh().catch(() => {})
    } catch (err) {
      setConfirm(false)
      setAmountError(err.message)
      sal.refetch()
    } finally { setBusy('') }
  }

  const saveBank = async (e) => {
    e.preventDefault()
    const x = {}
    const name = bf.bankName.trim()
    const ifsc = bf.ifscCode.trim().toUpperCase()
    if (name.length < 2 || name.length > 80) x.bankName = 'Enter the bank name (2–80 characters)'
    if (!ACCOUNT_NO.test(bf.accountNumber)) x.accountNumber = 'Account number must be 9–18 digits'
    if (!IFSC.test(ifsc)) x.ifscCode = 'Invalid IFSC code (example: SBIN0001234)'
    setErrs(x)
    if (Object.keys(x).length) return
    setBusy('bank')
    try {
      await withdrawals.saveBank({ bankName: name, accountNumber: bf.accountNumber, ifscCode: ifsc })
      toast.success('Bank details saved')
      setEditing(false)
      setBf({ bankName: '', accountNumber: '', ifscCode: '' })
      bank.refetch()
    } catch (err) { setErrs(err.fieldErrors || {}); toast.error(err.message) } finally { setBusy('') }
  }

  const columns = [
    { key: 'createdAt', header: 'Requested', render: (w) => <span className="small">{formatDateTime(w.createdAt)}</span> },
    { key: 'amount', header: 'Amount', render: (w) => <b>{formatINR(w.amount)}</b> },
    { key: 'status', header: 'Status', render: (w) => (
      <div><Badge tone={TONE[w.status]}>{w.status[0].toUpperCase() + w.status.slice(1)}</Badge>{w.rejectReason && <div className="tiny muted" style={{ marginTop: 4 }}>Reason: {w.rejectReason}</div>}</div>
    ) },
    { key: 'processedAt', header: 'Decided on', render: (w) => <span className="muted">{w.processedAt ? formatDate(w.processedAt) : '—'}</span> },
  ]

  if (sal.error) return <ErrorState error={sal.error} onRetry={sal.refetch} />

  return (
    <div className="stack-lg">
      <PageHeader title="Withdrawals" subtitle="Move your earnings to your bank account."
        actions={<Link to="/worker/earnings"><Button variant="secondary" icon={Banknote}>View earnings</Button></Link>} />

      <div className="grid grid-main-wide">
        <div className="balance-card">
          <div className="small" style={{ color: '#b9cbe6' }}>Available to withdraw</div>
          <div className="amt">₹<AnimatedNumber value={balance} /></div>
          <div className="small row-sm" style={{ color: '#b9cbe6' }}><Clock3 size={14} /> On hold for pending requests: {formatINR(held)}</div>
        </div>

        <Card>
          <CardHeader title="Request a withdrawal" icon={Send} />
          <form className="card-body stack" onSubmit={startRequest} noValidate>
            {!b && bank.data !== undefined && <Notice tone="warning">Add your bank details below before requesting a withdrawal.</Notice>}
            {b && <div className="small muted">To: <b style={{ color: 'var(--text)' }}>{b.bankName}</b> · <span className="mono">{b.accountNumberMasked}</span></div>}
            <Input label="Amount (₹)" inputMode="decimal" autoComplete="off" placeholder="e.g. 500" value={amount} onChange={onAmount}
              error={amountError} hint="Minimum ₹1. The amount is held right away and returned if rejected." disabled={!canRequest} />
            <div className="chips">
              {[[0.25, '25%'], [0.5, '50%'], [1, 'Max']].map(([share, label]) => (
                <button key={label} type="button" className="chip" disabled={!canRequest || !fromBalance(balance, share)} onClick={() => { setAmount(fromBalance(balance, share)); setAmountError('') }}>{label}</button>
              ))}
            </div>
            <Button type="submit" icon={Send} disabled={!canRequest} loading={busy === 'wd'}>Request withdrawal</Button>
            {b && cents(balance) < 100 && <p className="small muted">Your balance is below ₹1, so there is nothing to withdraw yet.</p>}
          </form>
        </Card>
      </div>

      <div className="grid grid-2">
        <Card>
          <CardHeader title="Bank details" icon={Landmark} action={b && !editing && <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>Update</Button>} />
          <div className="card-body">
            {bank.error ? <ErrorState error={bank.error} onRetry={bank.refetch} /> : bank.data === undefined ? <p className="muted">Loading…</p> : showForm ? (
              <form className="stack" onSubmit={saveBank} noValidate>
                {b && <Notice>For your security, enter the full account number again to update your details.</Notice>}
                <Input label="Bank name" value={bf.bankName} onChange={(e) => setBf((f) => ({ ...f, bankName: e.target.value }))} error={errs.bankName} placeholder="e.g. State Bank of India" />
                <Input label="Account number" inputMode="numeric" autoComplete="off" value={bf.accountNumber} onChange={(e) => setBf((f) => ({ ...f, accountNumber: e.target.value.replace(/\D/g, '').slice(0, 18) }))} error={errs.accountNumber} hint="Stored encrypted. Only the last 4 digits are ever shown." />
                <Input label="IFSC code" autoComplete="off" value={bf.ifscCode} onChange={(e) => setBf((f) => ({ ...f, ifscCode: e.target.value.toUpperCase().slice(0, 11) }))} error={errs.ifscCode} placeholder="SBIN0001234" />
                <div className="row"><Button type="submit" icon={Save} loading={busy === 'bank'}>Save bank details</Button>{b && <Button variant="ghost" onClick={() => { setEditing(false); setErrs({}) }}>Cancel</Button>}</div>
              </form>
            ) : (
              <dl className="kv" style={{ gridTemplateColumns: '110px 1fr' }}>
                <dt>Bank</dt><dd>{b.bankName}</dd>
                <dt>Account</dt><dd className="mono">{b.accountNumberMasked}</dd>
                <dt>IFSC</dt><dd className="mono">{b.ifscCode}</dd>
              </dl>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="How withdrawals work" icon={ShieldCheck} />
          <ol className="card-body stack-sm" style={{ margin: 0, paddingLeft: 36 }}>
            <li><b>Request.</b> Choose an amount. It leaves your balance straight away.</li>
            <li><b>Review.</b> An administrator checks and approves or rejects the request.</li>
            <li><b>Paid or returned.</b> If approved, it is paid to your bank. If rejected, the amount comes back to your balance with a reason.</li>
          </ol>
        </Card>
      </div>

      <Card className="table-card">
        <CardHeader title="Withdrawal history" subtitle={list.length >= 50 ? 'Showing your latest 50 requests' : undefined} />
        <div style={{ padding: '14px 20px' }}>
          <Chips value={filter} onChange={(v) => { setFilter(v); setPage(1) }} options={[{ value: '', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]} />
        </div>
        {hist.error ? <ErrorState error={hist.error} onRetry={hist.refetch} /> : (
          <DataTable columns={columns} rows={rows} loading={hist.loading && !hist.data}
            empty={<EmptyState icon={Banknote} title={filter ? 'No requests in this view' : 'No withdrawals yet'}>{filter ? 'Try another filter.' : 'Your requests and their status will appear here.'}</EmptyState>} />
        )}
        <Pagination pagination={{ page: safePage, limit: PAGE, total: filtered.length, totalPages }} onPage={setPage} />
      </Card>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={busy === 'wd'} onConfirm={sendRequest}
        title="Confirm withdrawal" confirmLabel="Confirm and request"
        message={b ? `Withdraw ${formatINR(Number(amount))} to ${b.bankName} (${b.accountNumberMasked})? The amount is held now and returned to your balance if the request is rejected.` : ''} />
    </div>
  )
}
