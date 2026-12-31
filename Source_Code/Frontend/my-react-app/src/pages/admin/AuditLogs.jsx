import { useState } from 'react'
import { ScrollText } from 'lucide-react'
import { admin } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useTitle } from '../../hooks/useTitle'
import { Card } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import { Badge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { formatDateTime, statusLabelSafe } from '../../utils/format'

const HEX = /^[a-f\d]{24}$/i

export default function AuditLogs() {
  useTitle('Audit logs')
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState({ complaintId: '', actorId: '', action: '' })
  const set = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value.trim() })); setPage(1) }
  const bad = (v) => v && !HEX.test(v)
  const params = { page, limit: 25, complaintId: HEX.test(filters.complaintId) ? filters.complaintId : undefined, actorId: HEX.test(filters.actorId) ? filters.actorId : undefined, action: filters.action || undefined }
  const { data, loading, error, refetch } = useQuery(() => admin.auditLogs(params), [page, params.complaintId, params.actorId, params.action])

  const columns = [
    { key: 'createdAt', header: 'Time', render: (l) => <span className="small">{formatDateTime(l.createdAt)}</span> },
    { key: 'action', header: 'Action', render: (l) => <span className="strong">{l.action.replaceAll('_', ' ')}</span> },
    { key: 'actor', header: 'Actor', render: (l) => <Badge tone={l.actorType === 'ai' ? 'violet' : l.actorType === 'system' ? 'neutral' : 'info'} dot={false}>{l.actorType}</Badge> },
    { key: 'change', header: 'Status change', render: (l) => (l.newStatus ? `${statusLabelSafe(l.previousStatus)} → ${statusLabelSafe(l.newStatus)}` : '—') },
    { key: 'desc', header: 'Details', render: (l) => <span className="small muted clamp-2">{l.description || '—'}</span> },
    { key: 'ai', header: 'AI', render: (l) => (l.aiModel ? <span className="small">{l.aiModel}{typeof l.aiConfidence === 'number' ? ` · ${Math.round(l.aiConfidence * 100)}%` : ''}</span> : <span className="muted">—</span>) },
  ]

  return (
    <div>
      <PageHeader title="Audit logs" subtitle="Immutable record of every status change, AI decision and sensitive access." />
      <Card className="table-card">
        <div className="toolbar" style={{ padding: 16, borderBottom: '1px solid var(--border-soft)' }}>
          <input className="input" placeholder="Complaint ID (24 hex)" onChange={set('complaintId')} aria-label="Complaint ID" style={bad(filters.complaintId) ? { borderColor: 'var(--danger)' } : undefined} />
          <input className="input" placeholder="Actor user ID (24 hex)" onChange={set('actorId')} aria-label="Actor ID" style={bad(filters.actorId) ? { borderColor: 'var(--danger)' } : undefined} />
          <input className="input" placeholder="Action, e.g. STATUS_CHANGED" onChange={set('action')} aria-label="Action" />
        </div>
        {error ? <ErrorState error={error} onRetry={refetch} /> : <DataTable columns={columns} rows={data?.logs} loading={loading} empty={<EmptyState icon={ScrollText} title="No log entries match" />} />}
        <Pagination pagination={data?.pagination} onPage={setPage} />
      </Card>
    </div>
  )
}
