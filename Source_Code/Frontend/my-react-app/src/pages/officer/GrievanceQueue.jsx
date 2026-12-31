import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ClipboardList, Search } from 'lucide-react'
import { admin, officer } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import { Card } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import Pagination from '../../components/ui/Pagination'
import PageHeader from '../../components/ui/PageHeader'
import { Switch } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { AiCell, DeadlineCell } from '../../components/complaints/Cells'
import { formatDate, truncate } from '../../utils/format'
import { PRIORITIES, STATUSES } from '../../utils/constants'
import { statusLabel } from '../../utils/status'

/** Used for both /officer/grievances and /admin/grievances. */
export default function GrievanceQueue({ mode = 'officer' }) {
  const isAdmin = mode === 'admin'
  useTitle(isAdmin ? 'All grievances' : 'Grievance queue')
  const navigate = useNavigate()
  const [sp, setSp] = useSearchParams()
  const { tick } = useNotifications()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState(sp.get('status') || '')
  const [priority, setPriority] = useState(sp.get('priority') || '')
  const [flagged, setFlagged] = useState(sp.get('flagged') === 'true')
  const [departmentId, setDepartmentId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const q = sp.get('q') || ''

  const lookups = useQuery(async () => (isAdmin ? { ...(await admin.departments()), ...(await admin.categories()) } : {}), [isAdmin])
  const { data, loading, error, refetch } = useQuery(() => (isAdmin
    ? admin.complaints({ page, limit: 15, status, priority, departmentId, categoryId })
    : officer.complaints({ page, limit: 15, status, priority, flagged: flagged ? 'true' : undefined })), [page, status, priority, flagged, departmentId, categoryId, isAdmin, tick])

  const rows = useMemo(() => (data?.complaints || []).filter((c) => !q || `${c.ticketId} ${c.description}`.toLowerCase().includes(q.toLowerCase())), [data, q])
  const reset = (fn) => (e) => { fn(e.target.value); setPage(1) }

  const columns = [
    { key: 'ticketId', header: 'Ticket', render: (c) => <span className="code-pill">{c.ticketId}</span> },
    { key: 'issue', header: 'Issue', render: (c) => <div><div className="cell-title">{truncate(c.description, 60)}</div><div className="small muted">{c.categoryId?.name || '—'}{isAdmin && c.departmentId?.name ? ` · ${c.departmentId.name}` : ''}</div></div> },
    { key: 'priority', header: 'Priority', render: (c) => <PriorityBadge priority={c.priority} /> },
    { key: 'ai', header: 'AI', render: (c) => <AiCell ai={c.aiAssessment} /> },
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    { key: 'due', header: 'Time left', render: (c) => <DeadlineCell complaint={c} /> },
    { key: 'createdAt', header: 'Submitted', render: (c) => <span className="muted">{formatDate(c.createdAt)}</span> },
  ]

  return (
    <div>
      <PageHeader title={isAdmin ? 'All grievances' : 'Grievance queue'} subtitle={isAdmin ? 'System-wide view of every complaint.' : 'Complaints for your department and those assigned to you.'} />
      <Card className="table-card">
        <div className="toolbar" style={{ padding: 16, borderBottom: '1px solid var(--border-soft)' }}>
          <div className="input-wrap"><span className="lead"><Search size={16} /></span>
            <input className="input" placeholder="Search ticket or text on this page…" value={q} onChange={(e) => { const n = new URLSearchParams(sp); if (e.target.value) n.set('q', e.target.value); else n.delete('q'); setSp(n, { replace: true }) }} aria-label="Search" /></div>
          <select className="select" value={status} onChange={reset(setStatus)} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select>
          <select className="select" value={priority} onChange={reset(setPriority)} aria-label="Priority"><option value="">All priorities</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
          {isAdmin ? (
            <>
              <select className="select" value={departmentId} onChange={reset(setDepartmentId)} aria-label="Department"><option value="">All departments</option>{lookups.data?.departments?.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select>
              <select className="select" value={categoryId} onChange={reset(setCategoryId)} aria-label="Category"><option value="">All categories</option>{lookups.data?.categories?.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select>
            </>
          ) : <Switch label="Needs human review" checked={flagged} onChange={(v) => { setFlagged(v); setPage(1) }} />}
        </div>
        {error ? <ErrorState error={error} onRetry={refetch} /> : (
          <DataTable columns={columns} rows={rows} loading={loading} onRowClick={(c) => navigate(`/${mode}/grievances/${c._id}`)}
            empty={<EmptyState icon={ClipboardList} title="No grievances match">Adjust the filters to see more complaints.</EmptyState>} />
        )}
        <Pagination pagination={data?.pagination} onPage={setPage} />
      </Card>
    </div>
  )
}
