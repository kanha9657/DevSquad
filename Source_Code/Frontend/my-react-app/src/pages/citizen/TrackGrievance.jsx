import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, CalendarClock, Radar, Search } from 'lucide-react'
import { complaints } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import PageHeader from '../../components/ui/PageHeader'
import Notice from '../../components/ui/Notice'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { SkeletonCard } from '../../components/ui/Skeleton'
import Pipeline from '../../components/complaints/Pipeline'
import Timeline from '../../components/complaints/Timeline'
import { formatDateTime, timeAgo, truncate } from '../../utils/format'
import { TICKET_PATTERN } from '../../utils/constants'

function TrackInner({ initial }) {
  const { tick } = useNotifications()
  const [, setSp] = useSearchParams()
  const [input, setInput] = useState(initial)
  const [formError, setFormError] = useState('')
  const ticket = initial

  const result = useQuery(async () => {
    if (!ticket) return null
    const { complaint } = await complaints.track(ticket)
    const { history } = await complaints.history(complaint._id)
    return { complaint, history }
  }, [ticket, tick])
  const recent = useQuery(() => complaints.mine({ limit: 5 }), [])

  const search = (e) => {
    e.preventDefault()
    const t = input.trim().toUpperCase()
    if (!TICKET_PATTERN.test(t)) return setFormError('Ticket IDs look like SGS-2026-0001')
    setFormError('')
    setSp({ ticket: t })
  }
  const c = result.data?.complaint

  return (
    <div className="stack-lg">
      <PageHeader title="Track a grievance" subtitle="Enter your ticket ID to see exactly where your complaint stands." />
      <Card>
        <form className="search-hero" onSubmit={search}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="input-wrap"><span className="lead"><Search size={18} /></span>
              <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Enter ticket ID, e.g. SGS-2026-0001" aria-label="Ticket ID" /></div>
            {formError && <div className="field-error" style={{ marginTop: 6 }} role="alert">{formError}</div>}
          </div>
          <Button type="submit" size="lg" loading={result.loading && !!ticket} icon={Radar}>Track</Button>
        </form>
      </Card>

      {ticket && result.loading && !result.data && <SkeletonCard lines={5} />}
      {ticket && result.error && (
        result.error.status === 404
          ? <Card><EmptyState icon={Search} title="Ticket not found">No grievance with ID <b>{ticket}</b> exists on your account. Check the ID and try again.</EmptyState></Card>
          : <Card><ErrorState error={result.error} onRetry={result.refetch} /></Card>
      )}

      {c && (
        <div className="grid grid-main">
          <Card pad className="stack">
            <div className="row between" style={{ flexWrap: 'wrap' }}>
              <div><span className="code-pill">{c.ticketId}</span><div className="small muted" style={{ marginTop: 6 }}>Updated {timeAgo(c.updatedAt)}</div></div>
              <div className="row-sm"><PriorityBadge priority={c.priority} /><StatusBadge status={c.status} /></div>
            </div>
            <Pipeline status={c.status} />
            {c.status === 'Rejected' && c.rejectReason && <Notice tone="danger" title="Rejection reason">{c.rejectReason}</Notice>}
            <dl className="kv">
              <dt>Submitted</dt><dd>{formatDateTime(c.createdAt)}</dd>
              <dt>Target date</dt><dd className="row-sm"><CalendarClock size={15} className="muted" />{c.deadline ? formatDateTime(c.deadline) : 'Set once an officer approves'}</dd>
              <dt>Feedback</dt><dd>{c.rated ? 'Thank you — you rated this grievance.' : ['Resolved'].includes(c.status) ? 'Not yet rated' : '—'}</dd>
            </dl>
            <Link to={`/citizen/grievances/${c._id}`}><Button variant="secondary" iconRight={ArrowRight}>Open full details</Button></Link>
          </Card>
          <Card>
            <CardHeader title="Progress timeline" />
            <div className="card-body"><Timeline entries={result.data.history} role="citizen" /></div>
          </Card>
        </div>
      )}

      {!ticket && (
        <Card flush>
          <CardHeader title="Your recent grievances" />
          {recent.data?.complaints?.length ? (
            <div className="list">
              {recent.data.complaints.map((r) => (
                <Link key={r._id} to={`/citizen/track?ticket=${r.ticketId}`} className="list-item">
                  <div className="grow"><div className="list-title"><span className="mono">{r.ticketId}</span></div><div className="small muted truncate">{truncate(r.description, 80)}</div></div>
                  <StatusBadge status={r.status} />
                </Link>
              ))}
            </div>
          ) : <EmptyState icon={Radar} title="Nothing to track yet">Once you submit a grievance, its ticket ID shows up here.</EmptyState>}
        </Card>
      )}
    </div>
  )
}

export default function TrackGrievance() {
  useTitle('Track grievance')
  const [sp] = useSearchParams()
  const ticket = (sp.get('ticket') || '').trim().toUpperCase()
  return <TrackInner key={ticket} initial={ticket} />
}
