import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileText, PlusCircle, Search } from 'lucide-react'
import { complaints } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import Pagination from '../../components/ui/Pagination'
import PageHeader from '../../components/ui/PageHeader'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { formatDate, truncate } from '../../utils/format'
import { PRIORITIES, STATUSES } from '../../utils/constants'
import { statusLabel } from '../../utils/status'
import { complaintPath } from '../../utils/paths'

export default function MyGrievances() {
  useTitle('My grievances')
  const navigate = useNavigate()
  const { tick } = useNotifications()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [priority, setPriority] = useState('')
  const [q, setQ] = useState('')
  const { data, loading, error, refetch } = useQuery(() => complaints.mine({ page, limit: 10, status }), [page, status, tick])

  const rows = useMemo(() => (data?.complaints || []).filter((c) => (
    (!category || c.categoryId?.name === category) &&
    (!priority || c.priority === priority) &&
    (!q || `${c.ticketId} ${c.description}`.toLowerCase().includes(q.toLowerCase()))
  )), [data, category, priority, q])
  const categories = useMemo(() => [...new Set((data?.complaints || []).map((c) => c.categoryId?.name).filter(Boolean))], [data])

  const columns = [
    { key: 'ticketId', header: 'Ticket', render: (c) => <span className="code-pill">{c.ticketId}</span> },
    { key: 'description', header: 'Issue', render: (c) => <span className="cell-title">{truncate(c.description, 64)}</span> },
    { key: 'cat', header: 'Category', render: (c) => c.categoryId?.name || '—' },
    { key: 'priority', header: 'Priority', render: (c) => <PriorityBadge priority={c.priority} /> },
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    { key: 'createdAt', header: 'Submitted', render: (c) => <span className="muted">{formatDate(c.createdAt)}</span> },
  ]

  return (
    <div>
      <PageHeader title="My grievances" subtitle="Every complaint you have filed, with live status."
        actions={<Link to="/citizen/submit"><Button icon={PlusCircle}>New grievance</Button></Link>} />
      <Card className="table-card">
        <div className="toolbar" style={{ padding: 16, borderBottom: '1px solid var(--border-soft)' }}>
          <div className="input-wrap"><span className="lead"><Search size={16} /></span><input className="input" placeholder="Search this page…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search grievances" /></div>
          <select className="select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} aria-label="Filter by status">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority">
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
        {error ? <ErrorState error={error} onRetry={refetch} /> : (
          <DataTable
            columns={columns} rows={rows} loading={loading} onRowClick={(c) => navigate(complaintPath('citizen', c._id))}
            empty={<EmptyState icon={FileText} title="No grievances found" action={<Link to="/citizen/submit"><Button size="sm" icon={PlusCircle}>Submit grievance</Button></Link>}>Try clearing the filters, or file a new grievance.</EmptyState>}
          />
        )}
        <Pagination pagination={data?.pagination} onPage={setPage} />
      </Card>
      <p className="tiny muted" style={{ marginTop: 10 }}>Status filtering is applied by the server; category, priority and search filter the rows on the current page.</p>
    </div>
  )
}
