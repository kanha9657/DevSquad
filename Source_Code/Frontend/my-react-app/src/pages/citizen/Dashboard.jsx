import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Bell, BadgeCheck, Clock3, FileText, Hammer, Inbox, PlusCircle, Star, TrendingUp } from 'lucide-react'
import { complaints } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import StatCard from '../../components/ui/StatCard'
import { StatusBadge } from '../../components/ui/Badge'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonList } from '../../components/ui/Skeleton'
import Notice from '../../components/ui/Notice'
import ProgressBar from '../../components/ui/ProgressBar'
import DonutChart from '../../components/charts/DonutChart'
import AreaTrend from '../../components/charts/AreaTrend'
import { firstName, monthKey, monthLabel, remainingText, slaProgress, timeAgo, truncate, formatPct } from '../../utils/format'
import { statusGroup } from '../../utils/status'
import { complaintPath } from '../../utils/paths'

export default function CitizenDashboard() {
  useTitle('Dashboard')
  const { user } = useAuth()
  const { items: notifs, tick } = useNotifications()
  const { data, loading, error, refetch } = useQuery(() => complaints.mine({ limit: 50 }), [tick])

  // Re-render each minute so the SLA countdowns stay current
  const [, setMinute] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setMinute((m) => m + 1), 60000)
    return () => clearInterval(id)
  }, [])

  const list = useMemo(() => data?.complaints || [], [data])
  const total = data?.pagination?.total ?? 0
  const partial = total > list.length

  const stats = useMemo(() => {
    const g = { pending: 0, progress: 0, resolved: 0, rejected: 0, disputed: 0 }
    list.forEach((c) => {
      const grp = statusGroup(c.status)
      if (grp === 'other') g[c.status === 'Rejected' ? 'rejected' : 'disputed'] += 1
      else g[grp] += 1
    })
    const rated = list.filter((c) => c.rated && c.rating)
    const avg = rated.length ? rated.reduce((t, c) => t + c.rating, 0) / rated.length : null
    const months = {}
    const now = new Date()
    for (let i = 5; i >= 0; i -= 1) months[monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1))] = 0
    list.forEach((c) => { const k = monthKey(c.createdAt); if (k in months) months[k] += 1 })
    return { ...g, avg, trend: Object.entries(months).map(([k, v]) => ({ name: monthLabel(k), value: v })) }
  }, [list])

  const donut = [
    { name: 'Pending', value: stats.pending, color: '#2563eb' },
    { name: 'In progress', value: stats.progress, color: '#14b8a6' },
    { name: 'Resolved', value: stats.resolved, color: '#16a34a' },
    { name: 'Rejected', value: stats.rejected, color: '#dc2626' },
    { name: 'Disputed', value: stats.disputed, color: '#d97706' },
  ]
  const rate = list.length ? stats.resolved / list.length : null

  return (
    <div className="stack-lg">
      <motion.div className="welcome" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div>
          <h1>Welcome back, {firstName(user.username)} 👋</h1>
          <p>Report a civic issue and follow it from AI triage all the way to resolution.</p>
        </div>
        <div className="row-wrap">
          <Link to="/citizen/track"><Button variant="secondary">Track a ticket</Button></Link>
          <Link to="/citizen/submit"><Button variant="teal" icon={PlusCircle}>Submit grievance</Button></Link>
        </div>
      </motion.div>

      {error && <ErrorState error={error} onRetry={refetch} />}

      <div className="grid grid-4">
        <StatCard icon={FileText} label="Total submitted" value={total} loading={loading && !data} tone="navy" to="/citizen/grievances" />
        <StatCard icon={Clock3} label="Pending" value={stats.pending} hint="Awaiting review or approval" loading={loading && !data} tone="warning" />
        <StatCard icon={Hammer} label="In progress" value={stats.progress} hint="Assigned or being fixed" loading={loading && !data} tone="teal" />
        <StatCard icon={BadgeCheck} label="Resolved" value={stats.resolved} loading={loading && !data} tone="success" />
      </div>
      {partial && <Notice>Status breakdown is calculated from your {list.length} most recent grievances out of {total}.</Notice>}

      <div className="grid grid-main">
        <div className="stack-lg">
          <Card>
            <CardHeader title="Submission activity" icon={TrendingUp} subtitle="Grievances filed per month (last 6 months)" />
            <div className="card-body"><AreaTrend data={stats.trend} name="Grievances" /></div>
          </Card>
          <Card flush>
            <CardHeader title="Recent activity" icon={Inbox} action={<Link to="/citizen/grievances" className="small strong">View all <ArrowRight size={13} style={{ verticalAlign: -2 }} /></Link>} />
            {loading && !data ? <SkeletonList /> : list.length === 0 ? (
              <EmptyState title="No grievances yet" action={<Link to="/citizen/submit"><Button icon={PlusCircle}>Submit your first grievance</Button></Link>}>
                Facing a civic issue? File it in a few steps and we will route it to the right department.
              </EmptyState>
            ) : (
              <div className="list">
                {list.slice(0, 5).map((c) => (
                  <Link key={c._id} to={complaintPath('citizen', c._id)} className="list-item">
                    <div className="list-icon"><FileText size={18} /></div>
                    <div className="grow">
                      <div className="list-title truncate">{truncate(c.description, 70)}</div>
                      <div className="small muted"><span className="mono">{c.ticketId}</span> · {c.categoryId?.name || 'General'} · {timeAgo(c.updatedAt || c.createdAt)}</div>
                    </div>
                    <SlaCountdown complaint={c} />
                    <StatusBadge status={c.status} />
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="stack-lg">
          <Card>
            <CardHeader title="Resolution statistics" />
            <div className="card-body stack">
              <DonutChart data={donut} centerValue={list.length} centerLabel="Grievances" />
              <div>
                <div className="row between small" style={{ marginBottom: 6 }}><span className="muted">Resolution rate</span><b>{formatPct(rate)}</b></div>
                <ProgressBar value={rate || 0} tone="success" label="Resolution rate" />
              </div>
              <div className="row between small">
                <span className="muted">Your average rating</span>
                <b className="row-sm"><Star size={14} fill="#f59e0b" color="#f59e0b" />{stats.avg ? stats.avg.toFixed(1) : '—'}</b>
              </div>
              <div className="row between small"><span className="muted">Reward points</span><b>{user.rewardPoints ?? 0}</b></div>
            </div>
          </Card>
          <Card flush>
            <CardHeader title="Notifications" icon={Bell} action={<Link to="/notifications" className="small strong">All</Link>} />
            {notifs.length === 0 ? <EmptyState icon={Bell} title="Nothing new">Updates about your grievances will appear here instantly.</EmptyState> : (
              <div className="list">
                {notifs.slice(0, 4).map((n) => (
                  <div key={n._id} className="list-item" style={{ alignItems: 'flex-start' }}>
                    <span className={`notif-dot ${n.isRead ? 'read' : ''}`} />
                    <div className="grow"><div className="list-title">{n.title}</div><div className="small muted clamp-2">{n.message}</div><div className="tiny subtle">{timeAgo(n.createdAt)}</div></div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

// Shown only for open complaints that have a real deadline from the backend
function SlaCountdown({ complaint }) {
  const sla = slaProgress(complaint)
  if (!sla || ['Resolved', 'Completed', 'Rejected'].includes(complaint.status)) return null
  return (
    <span className="small strong" style={{ color: sla.overdue ? 'var(--danger)' : 'var(--text)', whiteSpace: 'nowrap' }}>
      {remainingText(sla.remainingMs)}
    </span>
  )
}
