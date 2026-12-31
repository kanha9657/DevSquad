import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, MapPin, Siren } from 'lucide-react'
import { officer } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import { Badge, PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { Card, CardHeader } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { formatDate, formatDateTime, timeAgo } from '../../utils/format'

export function IncidentList() {
  useTitle('Incidents')
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const { data, loading, error, refetch } = useQuery(() => officer.incidents({ page, limit: 12 }), [page])
  const base = `/${user.role}/incidents`
  return (
    <div className="stack-lg">
      <PageHeader title="Incidents" subtitle="Clusters of similar complaints the AI grouped together. Each complaint stays an independent ticket." />
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading && !data ? <SkeletonCard lines={4} /> : !data?.incidents?.length ? (
        <Card><EmptyState icon={Siren} title="No incidents yet">When several citizens report the same problem, the AI links them into an incident that shows up here.</EmptyState></Card>
      ) : (
        <div className="grid grid-3">
          {data.incidents.map((i, n) => (
            <motion.div key={i._id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.03 }}>
              <Link to={`${base}/${i._id}`} className="card card-pad card-hover stack-sm" style={{ color: 'inherit', display: 'flex', height: '100%' }}>
                <div className="row between"><span className="code-pill">{i.incidentId}</span><Badge tone={i.status === 'Open' ? 'warning' : 'success'}>{i.status}</Badge></div>
                <div className="strong clamp-2">{i.title || 'Untitled incident'}</div>
                <div className="small muted row-sm"><MapPin size={14} />{[i.location?.locality, i.location?.district].filter(Boolean).join(', ') || 'Location unknown'}</div>
                <div className="row between small muted" style={{ marginTop: 'auto' }}><b style={{ color: 'var(--navy)', fontSize: 18 }}>{i.totalComplaints}<span className="small muted" style={{ fontWeight: 500 }}> complaints</span></b><span>{timeAgo(i.updatedAt)}</span></div>
              </Link>
            </motion.div>
          ))}
        </div>
      )}
      <Card className="table-card"><Pagination pagination={data?.pagination} onPage={setPage} /></Card>
    </div>
  )
}

export function IncidentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data, error, refetch } = useQuery(() => officer.incident(id), [id])
  const inc = data?.incident
  useTitle(inc?.incidentId || 'Incident')
  if (error) return <ErrorState error={error} onRetry={refetch} title={error.status === 404 ? 'Incident not found' : undefined} />
  if (!inc) return <SkeletonCard lines={6} />
  const columns = [
    { key: 'ticketId', header: 'Ticket', render: (c) => <span className="code-pill">{c.ticketId}</span> },
    { key: 'loc', header: 'Location', render: (c) => [c.location?.locality, c.location?.district].filter(Boolean).join(', ') || '—' },
    { key: 'priority', header: 'Priority', render: (c) => <PriorityBadge priority={c.priority} /> },
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    { key: 'createdAt', header: 'Filed', render: (c) => formatDate(c.createdAt) },
  ]
  return (
    <div className="stack-lg">
      <Link to={`/${user.role}/incidents`} className="row-sm small strong"><ArrowLeft size={15} /> All incidents</Link>
      <Card pad className="stack-sm">
        <div className="row between" style={{ flexWrap: 'wrap' }}><span className="code-pill">{inc.incidentId}</span><Badge tone={inc.status === 'Open' ? 'warning' : 'success'}>{inc.status}</Badge></div>
        <h1>{inc.title || 'Untitled incident'}</h1>
        {inc.description && <p className="muted">{inc.description}</p>}
        <div className="small muted">{inc.totalComplaints} linked complaints · created {formatDateTime(inc.createdAt)}</div>
      </Card>
      <Notice tone="violet">Linked complaints are never merged or closed automatically — each is handled as its own ticket by an officer.</Notice>
      <div className="grid grid-main-wide">
        <Card className="table-card">
          <CardHeader title="Linked complaints" />
          <DataTable columns={columns} rows={data.complaints} onRowClick={(c) => navigate(`/${user.role}/grievances/${c._id}`)} empty={<EmptyState title="No complaints" />} />
        </Card>
        <Card>
          <CardHeader title="Affected locations" icon={MapPin} />
          <div className="card-body">{data.affectedLocations?.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{data.affectedLocations.map((l) => <li key={l}>{l}</li>)}</ul> : <p className="muted">No location data recorded.</p>}</div>
        </Card>
      </div>
    </div>
  )
}
