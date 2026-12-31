import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { motion } from 'framer-motion'
import { BadgeCheck, CalendarOff, ClipboardList, Hammer, IndianRupee, Power, Wallet } from 'lucide-react'
import { worker } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import StatCard from '../../components/ui/StatCard'
import { Input, Textarea } from '../../components/ui/Field'
import { Badge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonCard } from '../../components/ui/Skeleton'
import TaskCard from '../../components/dashboard/TaskCard'
import CompleteModal from '../../components/dashboard/CompleteModal'
import { firstName, formatDate, formatINR } from '../../utils/format'

const STATUS_TONE = { available: 'success', busy: 'warning', offline: 'neutral', emergency_leave: 'danger' }

export default function WorkerDashboard() {
  useTitle('Worker dashboard')
  const { user } = useAuth()
  const { tick } = useNotifications()
  const d = useQuery(() => worker.dashboard(), [tick])
  const sal = useQuery(() => worker.salary(), [tick])
  const [completing, setCompleting] = useState(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [leave, setLeave] = useState({ leaveFrom: '', leaveTo: '', reason: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const w = d.data?.worker
  const counts = d.data?.counts || {}
  const active = d.data?.activeComplaints || []
  const done = (counts.Completed || 0) + (counts.Resolved || 0)

  const toggle = async () => {
    const next = w.workerStatus === 'available' ? 'offline' : 'available'
    setBusy(true)
    try { const r = await worker.setAvailability(next); toast.success(r.message); d.refetch() } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  const submitLeave = async () => {
    setBusy(true); setErr('')
    try {
      const r = await worker.applyLeave({ leaveFrom: new Date(leave.leaveFrom).toISOString(), leaveTo: new Date(leave.leaveTo).toISOString(), reason: leave.reason.trim() })
      toast.success(r.message); setLeaveOpen(false); d.refetch()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (d.error) return <ErrorState error={d.error} onRetry={d.refetch} />

  return (
    <div className="stack-lg">
      <motion.div className="welcome" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div>
          <h1>Hello, {firstName(user.username)}</h1>
          <p>{active.length ? `You have ${active.length} active task${active.length > 1 ? 's' : ''}.` : 'No active tasks right now.'}</p>
          {w && <div style={{ marginTop: 10 }}><Badge tone={STATUS_TONE[w.workerStatus] || 'neutral'}>{(w.workerStatus || 'unknown').replaceAll('_', ' ')}</Badge></div>}
        </div>
        <div className="row-wrap">
          <Button variant="secondary" icon={CalendarOff} onClick={() => { setErr(''); setLeaveOpen(true) }}>Apply for leave</Button>
          {w && <Button variant="teal" icon={Power} loading={busy} disabled={w.workerStatus === 'busy'} onClick={toggle}>{w.workerStatus === 'available' ? 'Go offline' : 'Go available'}</Button>}
        </div>
      </motion.div>

      {w?.workerStatus === 'emergency_leave' && <Notice tone="warning" title="You are on leave">{w.leaveReason || 'Leave recorded'}{w.leaveFrom && ` · ${formatDate(w.leaveFrom)} → ${formatDate(w.leaveTo)}`}. Tap “Go available” to end your leave early.</Notice>}
      {w?.workerStatus === 'busy' && <Notice>Availability can’t be changed while you have active assignments.</Notice>}

      <div className="grid grid-4">
        <StatCard icon={Hammer} label="Active tasks" value={(counts.Assigned || 0) + (counts.In_Progress || 0)} loading={d.loading && !d.data} tone="teal" />
        <StatCard icon={ClipboardList} label="Awaiting verification" value={counts.Completed || 0} loading={d.loading && !d.data} tone="warning" />
        <StatCard icon={BadgeCheck} label="Completed & resolved" value={done} loading={d.loading && !d.data} tone="success" />
        <StatCard icon={Wallet} label="Available balance" value={formatINR(w?.balance ?? sal.data?.balance ?? 0)} loading={d.loading && !d.data} tone="navy" to="/worker/earnings" hint={sal.data ? `${formatINR(sal.data.totalPending)} pending` : undefined} />
      </div>

      <div className="grid grid-main">
        <div className="stack">
          <div className="row between"><h2>Active tasks</h2><Link to="/worker/tasks" className="small strong">All tasks</Link></div>
          {d.loading && !d.data ? <SkeletonCard lines={3} /> : active.length === 0 ? (
            <Card><EmptyState icon={Hammer} title="No active tasks">New assignments from your officer will appear here, and you’ll get a live notification.</EmptyState></Card>
          ) : active.map((t) => <TaskCard key={t._id} task={t} onChanged={d.refetch} onComplete={setCompleting} />)}
        </div>
        <Card>
          <CardHeader title="Earnings snapshot" icon={IndianRupee} />
          <div className="card-body stack-sm">
            <div className="row between"><span className="muted">Balance</span><b>{formatINR(w?.balance ?? 0)}</b></div>
            <div className="row between"><span className="muted">Paid so far</span><b>{formatINR(sal.data?.totalPaid)}</b></div>
            <div className="row between"><span className="muted">Pending (not yet resolved)</span><b>{formatINR(sal.data?.totalPending)}</b></div>
            <Link to="/worker/withdrawals"><Button block variant="secondary" style={{ marginTop: 8 }}>Withdrawals & bank details</Button></Link>
          </div>
        </Card>
      </div>

      <CompleteModal task={completing} onClose={() => setCompleting(null)} onDone={() => { d.refetch(); sal.refetch() }} />
      <Modal open={leaveOpen} onClose={() => !busy && setLeaveOpen(false)} busy={busy} title="Apply for leave" subtitle="You can’t apply while you have active assignments."
        footer={<><Button variant="secondary" onClick={() => setLeaveOpen(false)} disabled={busy}>Cancel</Button><Button loading={busy} disabled={!leave.leaveFrom || !leave.leaveTo || leave.reason.trim().length < 3} onClick={submitLeave}>Submit</Button></>}>
        <div className="stack">
          {err && <Notice tone="danger">{err}</Notice>}
          <div className="form-grid">
            <Input label="From" type="datetime-local" required value={leave.leaveFrom} onChange={(e) => setLeave((l) => ({ ...l, leaveFrom: e.target.value }))} />
            <Input label="To" type="datetime-local" required value={leave.leaveTo} onChange={(e) => setLeave((l) => ({ ...l, leaveTo: e.target.value }))} />
          </div>
          <Textarea label="Reason" required rows={3} maxLength={300} value={leave.reason} onChange={(e) => setLeave((l) => ({ ...l, reason: e.target.value }))} />
        </div>
      </Modal>
    </div>
  )
}
