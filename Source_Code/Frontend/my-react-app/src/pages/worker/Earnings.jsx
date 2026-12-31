import { Link } from 'react-router-dom'
import { Banknote, CheckCircle2, Clock3, Landmark } from 'lucide-react'
import { worker } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import PageHeader from '../../components/ui/PageHeader'
import StatCard from '../../components/ui/StatCard'
import AnimatedNumber from '../../components/ui/AnimatedNumber'
import { Badge, StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { formatDate, formatINR } from '../../utils/format'

export default function Earnings() {
  useTitle('Earnings')
  const { tick } = useNotifications()
  const sal = useQuery(() => worker.salary(), [tick])
  const balance = sal.data?.balance ?? 0

  const jobCols = [
    { key: 'ticketId', header: 'Ticket', render: (j) => <span className="code-pill">{j.ticketId}</span> },
    { key: 'amount', header: 'Payout', render: (j) => <b>{formatINR(j.amount)}</b> },
    { key: 'status', header: 'Status', render: (j) => <StatusBadge status={j.status} /> },
    { key: 'paid', header: 'Credited', render: (j) => (j.salaryPaid ? <Badge tone="success">Credited</Badge> : <Badge tone="warning">Pending</Badge>) },
    { key: 'completedAt', header: 'Completed', render: (j) => <span className="muted">{formatDate(j.completedAt)}</span> },
  ]

  if (sal.error) return <ErrorState error={sal.error} onRetry={sal.refetch} />

  return (
    <div className="stack-lg">
      <PageHeader title="Earnings" subtitle="Payouts are credited when an officer marks your completed job as resolved." />
      <div className="grid grid-main-wide">
        <div className="balance-card">
          <div className="small" style={{ color: '#b9cbe6' }}>Available balance</div>
          <div className="amt">₹<AnimatedNumber value={balance} /></div>
          <div className="small" style={{ color: '#b9cbe6' }}>Paid so far {formatINR(sal.data?.totalPaid)} · Pending {formatINR(sal.data?.totalPending)}</div>
        </div>
        <Card pad className="stack-sm">
          <div className="strong row-sm"><Landmark size={18} className="muted" />Ready to withdraw?</div>
          <p className="small muted">Request a withdrawal and manage your bank details on the Withdrawals page.</p>
          <Link to="/worker/withdrawals"><Button block icon={Banknote}>Go to withdrawals</Button></Link>
        </Card>
      </div>

      <div className="grid grid-3">
        <StatCard icon={CheckCircle2} label="Credited so far" value={formatINR(sal.data?.totalPaid)} loading={sal.loading && !sal.data} tone="success" />
        <StatCard icon={Clock3} label="Pending credit" value={formatINR(sal.data?.totalPending)} loading={sal.loading && !sal.data} tone="warning" hint="Awaiting officer verification" />
        <StatCard icon={Banknote} label="Jobs with payout" value={sal.data?.jobs?.length ?? 0} loading={sal.loading && !sal.data} tone="teal" />
      </div>

      <Card className="table-card">
        <CardHeader title="Payout history" />
        <DataTable columns={jobCols} rows={sal.data?.jobs} loading={sal.loading}
          empty={<EmptyState icon={Banknote} title="No payouts yet">Payouts appear after an officer sets an amount and resolves your job.</EmptyState>} />
      </Card>
    </div>
  )
}
