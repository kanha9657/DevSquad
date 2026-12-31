import { Activity, CheckCircle2, CircleSlash, HeartPulse, ScrollText, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import { admin, system } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import PageHeader from '../../components/ui/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonList } from '../../components/ui/Skeleton'
import { timeAgo } from '../../utils/format'

const COVERAGE = [
  { ok: true, title: 'Citizen, officer, worker and admin workflows', text: 'Wired to the live REST API with role-based routing.' },
  { ok: true, title: 'Real-time notifications', text: 'Socket.IO over the same httpOnly cookie session.' },
  { ok: true, title: 'AI assessments', text: 'Rendered exactly as stored by the backend; officers/admins only.' },
  { ok: 'added', title: 'Worker list for officers', text: 'GET /officer/workers was added so officers can assign work. Without it the UI asks for a worker ID.' },
  { ok: false, title: 'Admin analytics endpoint', text: 'Dashboard totals are assembled from user, complaint and analytics endpoints; department/category charts use the latest 100 complaints.' },
  { ok: false, title: 'Rewards & coupon administration', text: 'Coupons are citizen-only in the API — there are no admin coupon endpoints.' },
  { ok: false, title: 'Resend verification code', text: 'No endpoint exists to resend a registration OTP.' },
  { ok: false, title: 'Change password while signed in', text: 'Only the emailed-OTP reset flow exists.' },
  { ok: false, title: 'Officer-visible audit trail', text: 'Audit logs are admin-only; officers see the complaint but not its history.' },
  { ok: false, title: 'Grievance title field', text: 'The API has no title; the submit form prepends it to the description.' },
  { ok: false, title: 'Citizen-visible AI details', text: 'By design the API hides aiAssessment from citizens.' },
]

export default function SystemActivity() {
  useTitle('System activity')
  const { tick, live } = useNotifications()
  const health = useQuery(async () => { const t0 = performance.now(); const r = await system.health(); return { r, ms: Math.round(performance.now() - t0) } }, [tick])
  const logs = useQuery(() => admin.auditLogs({ limit: 15 }), [tick])

  return (
    <div className="stack-lg">
      <PageHeader title="System activity" subtitle="Service health, live activity and an honest map of what the backend supports." />
      <div className="grid grid-3">
        <Card pad className="row"><div className="stat-icon success"><HeartPulse size={21} /></div><div><div className="stat-label">API</div>{health.error ? <Badge tone="danger">Unreachable</Badge> : health.data ? <div><Badge tone="success">Healthy</Badge> <span className="small muted">{health.data.ms} ms</span></div> : <span className="muted">Checking…</span>}</div></Card>
        <Card pad className="row"><div className="stat-icon teal"><Activity size={21} /></div><div><div className="stat-label">Realtime (Socket.IO)</div><Badge tone={live === 'connected' ? 'success' : 'warning'}>{live === 'connected' ? 'Connected' : 'Reconnecting'}</Badge></div></Card>
        <Card pad className="row"><div className="stat-icon violet"><Wrench size={21} /></div><div><div className="stat-label">AI service</div><span className="small muted">Health is not exposed by the backend. Check the analysis status on a recent complaint.</span></div></Card>
      </div>
      <div className="grid grid-main">
        <Card flush>
          <CardHeader title="Latest activity" icon={ScrollText} action={<Link to="/admin/audit-logs"><Button size="sm" variant="secondary">Full audit log</Button></Link>} />
          {logs.error ? <ErrorState error={logs.error} onRetry={logs.refetch} /> : logs.loading && !logs.data ? <SkeletonList rows={6} /> : !logs.data?.logs?.length ? <EmptyState icon={ScrollText} title="No activity yet" /> : (
            <div className="list">{logs.data.logs.map((l) => (
              <div key={l._id} className="list-item"><div className="grow"><div className="list-title">{l.action.replaceAll('_', ' ')}</div><div className="small muted clamp-2">{l.description}</div></div><Badge tone={l.actorType === 'ai' ? 'violet' : 'neutral'} dot={false}>{l.actorType}</Badge><span className="tiny subtle">{timeAgo(l.createdAt)}</span></div>))}</div>
          )}
        </Card>
        <Card>
          <CardHeader title="Backend coverage" subtitle="What is wired, added or unavailable" />
          <div className="card-body">
            {COVERAGE.map((c) => (
              <div key={c.title} className="coverage-row">
                {c.ok === true ? <CheckCircle2 size={18} color="#16a34a" /> : c.ok === 'added' ? <Wrench size={18} color="#2563eb" /> : <CircleSlash size={18} color="#d97706" />}
                <div><div className="strong small">{c.title}</div><div className="small muted">{c.text}</div></div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
