import { useState } from 'react'
import toast from 'react-hot-toast'
import { Check, Landmark, X } from 'lucide-react'
import { admin } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import DataTable from '../../components/ui/DataTable'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import Chips from '../../components/ui/Chips'
import { Badge } from '../../components/ui/Badge'
import { Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import AreaTrend from '../../components/charts/AreaTrend'
import { formatDateTime, formatINR, monthLabel } from '../../utils/format'

const TONE = { pending: 'warning', approved: 'success', rejected: 'danger' }

export default function Withdrawals() {
  useTitle('Withdrawals')
  const { tick } = useNotifications()
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const list = useQuery(() => admin.withdrawals({ status, page, limit: 10 }), [status, page, tick])
  const stats = useQuery(() => admin.withdrawalStats(), [tick])
  const [approve, setApprove] = useState(null)
  const [reject, setReject] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const done = () => { list.refetch(); stats.refetch() }
  const doApprove = async () => {
    setBusy(true)
    try { await admin.approveWithdrawal(approve._id); toast.success('Withdrawal approved'); setApprove(null); done() } catch (e) { toast.error(e.message); setApprove(null) } finally { setBusy(false) }
  }
  const doReject = async () => {
    setBusy(true); setErr('')
    try { await admin.rejectWithdrawal(reject._id, reason.trim()); toast.success('Withdrawal rejected and funds returned'); setReject(null); setReason(''); done() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'createdAt', header: 'Requested', render: (w) => <span className="small">{formatDateTime(w.createdAt)}</span> },
    { key: 'worker', header: 'Worker', render: (w) => <div><div className="cell-title">{w.workerId?.username || '—'}</div><div className="small muted">{w.workerId?.email}</div></div> },
    { key: 'amount', header: 'Amount', render: (w) => <b>{formatINR(w.amount)}</b> },
    { key: 'bank', header: 'Bank', render: (w) => (w.bank ? <div className="small">{w.bank.bankName}<div className="mono muted">{w.bank.accountNumberMasked} · {w.bank.ifscCode}</div></div> : <span className="muted small">No bank details</span>) },
    { key: 'status', header: 'Status', render: (w) => <div><Badge tone={TONE[w.status]}>{w.status[0].toUpperCase() + w.status.slice(1)}</Badge>{w.rejectReason && <div className="tiny muted">{w.rejectReason}</div>}</div> },
    { key: 'a', header: '', align: 'right', render: (w) => w.status === 'pending' && (
      <div className="row-sm" style={{ justifyContent: 'flex-end' }}>
        <Button size="sm" variant="teal" icon={Check} onClick={() => setApprove(w)}>Approve</Button>
        <Button size="sm" variant="secondary" icon={X} onClick={() => { setReject(w); setReason(''); setErr('') }}>Reject</Button>
      </div>) },
  ]
  const s = stats.data
  const trend = (s?.monthly || []).map((m) => ({ name: `${monthLabel(`${m.year}-${String(m.month).padStart(2, '0')}`)} ${String(m.year).slice(2)}`, value: m.totalAmount || 0 }))

  return (
    <div className="stack-lg">
      <PageHeader title="Withdrawals" subtitle="Review worker payout requests. Funds are held on request and returned on rejection." />
      {stats.data && (
        <Card>
          <CardHeader title="Payout statistics" icon={Landmark} />
          <div className="card-body">
            {trend.length ? <AreaTrend data={trend} name="Amount (₹)" color="#2563eb" height={200} /> : <p className="muted">No approved payouts yet.</p>}
          </div>
        </Card>
      )}
      <Card className="table-card">
        <div style={{ padding: 16, borderBottom: '1px solid var(--border-soft)' }}>
          <Chips value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={[{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: '', label: 'All' }]} />
        </div>
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : <DataTable columns={columns} rows={list.data?.withdrawals} loading={list.loading} empty={<EmptyState icon={Landmark} title="No withdrawal requests">Nothing to review in this view.</EmptyState>} />}
        <Pagination pagination={list.data?.pagination} onPage={setPage} />
      </Card>

      <ConfirmDialog open={!!approve} onClose={() => setApprove(null)} loading={busy} onConfirm={doApprove} title="Approve withdrawal?" confirmLabel="Approve"
        message={approve ? `Confirm that ${formatINR(approve.amount)} has been paid to ${approve.workerId?.username || 'the worker'}.` : ''} />
      <Modal open={!!reject} onClose={() => !busy && setReject(null)} busy={busy} title="Reject withdrawal" subtitle={reject ? `${formatINR(reject.amount)} · ${reject.workerId?.username || ''}` : ''}
        footer={<><Button variant="secondary" onClick={() => setReject(null)} disabled={busy}>Cancel</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={doReject}>Reject & refund</Button></>}>
        <div className="stack">
          {err && <Notice tone="danger">{err}</Notice>}
          <Textarea label="Reason (shown to the worker)" required rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </Modal>
    </div>
  )
}
