import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Activity, BadgeCheck, Building2, ClipboardList, Clock3, HardHat, Landmark, ScrollText, Siren, Timer, UserCog, Users, UserRound } from 'lucide-react'
import { admin, officer } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import { Card, CardHeader } from '../../components/ui/Card'
import StatCard from '../../components/ui/StatCard'
import Notice from '../../components/ui/Notice'
import ProgressBar from '../../components/ui/ProgressBar'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonList } from '../../components/ui/Skeleton'
import DonutChart from '../../components/charts/DonutChart'
import BarCard from '../../components/charts/BarCard'
import { firstName, formatPct, hoursToText, timeAgo } from '../../utils/format'
import { PRIORITY_META, STATUS_META } from '../../utils/status'
import { PRIORITIES } from '../../utils/constants'

const TONE_COLOR = { info: '#2563eb', violet: '#7c3aed', warning: '#d97706', teal: '#14b8a6', success: '#16a34a', danger: '#dc2626' }

export default function AdminDashboard() {
  useTitle('Admin dashboard')
  const { user } = useAuth()
  const { tick } = useNotifications()
  const a = useQuery(() => officer.analytics(), [tick])
  const counts = useQuery(async () => {
    const [all, citizen, off, wk, adm, wd] = await Promise.all([
      admin.users({ limit: 1 }), admin.users({ role: 'citizen', limit: 1 }), admin.users({ role: 'officer', limit: 1 }),
      admin.users({ role: 'worker', limit: 1 }), admin.users({ role: 'admin', limit: 1 }), admin.withdrawals({ status: 'pending', limit: 1 }),
    ])
    const t = (r) => r.pagination?.total ?? 0
    return { all: t(all), citizen: t(citizen), officer: t(off), worker: t(wk), admin: t(adm), pendingWithdrawals: t(wd) }
  }, [tick])
  const recent = useQuery(() => admin.complaints({ limit: 100 }), [tick])
  const logs = useQuery(() => admin.auditLogs({ limit: 8 }), [tick])

  const s = a.data?.byStatus || {}
  const p = a.data?.byPriority || {}
  const total = Object.values(s).reduce((t, v) => t + v, 0)
  const pending = (s.Submitted || 0) + (s.AI_Processing || 0) + (s.Pending_Review || 0) + (s.Approved || 0)
  const open = pending + (s.Assigned || 0) + (s.In_Progress || 0) + (s.Reopened || 0)
  const overduePct = open ? (a.data?.overdue || 0) / open : 0
  const c = counts.data

  const { depts, cats } = useMemo(() => {
    const d = {}; const k = {}
    ;(recent.data?.complaints || []).forEach((x) => {
      const dn = x.departmentId?.name || 'Unassigned'
      d[dn] ||= { name: dn, total: 0, resolved: 0 }
      d[dn].total += 1
      if (x.status === 'Resolved') d[dn].resolved += 1
      const cn = x.categoryId?.name || 'Other'
      k[cn] = (k[cn] || 0) + 1
    })
    return {
      depts: Object.values(d).sort((x, y) => y.total - x.total).slice(0, 6),
      cats: Object.entries(k).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([name, value]) => ({ name, value })),
    }
  }, [recent.data])

  const statusData = Object.entries(s).map(([k, v]) => ({ name: STATUS_META[k]?.label || k, value: v, color: TONE_COLOR[STATUS_META[k]?.tone] || '#94a3b8' }))
  const prioData = PRIORITIES.map((k) => ({ name: k, value: p[k] || 0, color: PRIORITY_META[k].color }))
  const sample = recent.data?.complaints?.length || 0

  return (
    <div className="stack-lg">
      <motion.div className="welcome" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div><h1>Control center</h1><p>Welcome, {firstName(user.username)}. {a.data ? `${total} grievances in the system, ${pending} awaiting action.` : 'Loading system overview…'}</p></div>
        <div className="row-wrap">
          <Link to="/admin/withdrawals" className="btn btn-secondary">{c?.pendingWithdrawals ? `${c.pendingWithdrawals} pending withdrawals` : 'Withdrawals'}</Link>
          <Link to="/admin/grievances" className="btn btn-teal">All grievances</Link>
        </div>
      </motion.div>
      {(a.error || counts.error) && <ErrorState error={a.error || counts.error} onRetry={() => { a.refetch(); counts.refetch() }} />}

      <div className="grid grid-4">
        <StatCard icon={Users} label="Total users" value={c?.all ?? 0} loading={counts.loading && !c} tone="navy" to="/admin/users" />
        <StatCard icon={UserRound} label="Citizens" value={c?.citizen ?? 0} loading={counts.loading && !c} to="/admin/users" />
        <StatCard icon={UserCog} label="Officers" value={c?.officer ?? 0} loading={counts.loading && !c} tone="violet" to="/admin/officers" />
        <StatCard icon={HardHat} label="Workers" value={c?.worker ?? 0} loading={counts.loading && !c} tone="teal" to="/admin/workers" />
        <StatCard icon={ClipboardList} label="Total grievances" value={total} loading={a.loading && !a.data} tone="navy" to="/admin/grievances" />
        <StatCard icon={Clock3} label="Pending" value={pending} loading={a.loading && !a.data} tone="warning" hint="Submitted → approved" />
        <StatCard icon={BadgeCheck} label="Resolved" value={s.Resolved || 0} loading={a.loading && !a.data} tone="success" />
        <StatCard icon={Siren} label="Open incidents" value={a.data?.openIncidents ?? 0} loading={a.loading && !a.data} tone="violet" to="/admin/incidents" />
      </div>

      <div className="grid grid-3">
        <Card><CardHeader title="Grievances by status" /><div className="card-body"><DonutChart data={statusData} centerLabel="Grievances" /></div></Card>
        <Card><CardHeader title="Priority distribution" /><div className="card-body"><BarCard data={prioData} height={240} /></div></Card>
        <Card>
          <CardHeader title="SLA performance" icon={Timer} />
          <div className="card-body stack">
            <div><div className="row between small" style={{ marginBottom: 6 }}><span className="muted">Open cases past deadline</span><b>{a.data?.overdue ?? 0} / {open}</b></div><ProgressBar value={overduePct} tone={overduePct > 0.25 ? 'danger' : overduePct > 0.1 ? 'warning' : 'success'} label="Overdue share" /></div>
            <div className="row between small"><span className="muted">Avg. resolution time</span><b>{hoursToText(a.data?.averageResolutionHours)}</b></div>
            <div className="row between small"><span className="muted">Avg. citizen rating</span><b>{a.data?.averageRating ? `${a.data.averageRating.toFixed(1)} / 5 (${a.data.ratedCount})` : '—'}</b></div>
            <div className="row between small"><span className="muted">On-time share of open cases</span><b>{formatPct(1 - overduePct)}</b></div>
          </div>
        </Card>
      </div>

      <div className="grid grid-2">
        <Card>
          <CardHeader title="Department performance" icon={Building2} subtitle={`Latest ${sample} complaints`} />
          <div className="card-body stack">
            {recent.loading && !recent.data ? <SkeletonList rows={3} /> : depts.length === 0 ? <EmptyState title="No data yet" /> : depts.map((d) => (
              <div key={d.name}>
                <div className="row between small" style={{ marginBottom: 6 }}><span className="strong truncate">{d.name}</span><span className="muted">{d.resolved}/{d.total} resolved · {formatPct(d.total ? d.resolved / d.total : 0)}</span></div>
                <ProgressBar value={d.total ? d.resolved / d.total : 0} tone="success" label={`${d.name} resolution`} />
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="Category statistics" subtitle={`Top categories in the latest ${sample} complaints`} />
          <div className="card-body">{cats.length ? <BarCard data={cats} layout="vertical" height={Math.max(180, cats.length * 44)} color="#14b8a6" /> : <EmptyState title="No data yet" />}</div>
        </Card>
      </div>
      <Notice>Department and category charts use the latest {sample} complaints because the backend has no aggregate endpoint for them; totals and distributions above are exact.</Notice>

      <Card flush>
        <CardHeader title="Recent system activity" icon={Activity} action={<Link to="/admin/audit-logs" className="small strong">Audit logs</Link>} />
        {logs.loading && !logs.data ? <SkeletonList /> : !logs.data?.logs?.length ? <EmptyState icon={ScrollText} title="No activity recorded yet" /> : (
          <div className="list">{logs.data.logs.map((l) => (
            <div key={l._id} className="list-item"><div className="list-icon"><ScrollText size={17} /></div>
              <div className="grow"><div className="list-title">{l.action.replaceAll('_', ' ')}</div><div className="small muted clamp-2">{l.description || `${l.previousStatus || ''} → ${l.newStatus || ''}`}</div></div>
              <div className="right small muted">{l.actorType}<div className="tiny">{timeAgo(l.createdAt)}</div></div></div>))}</div>
        )}
      </Card>
      <p className="tiny muted"><Landmark size={12} style={{ verticalAlign: -2 }} /> Counts refresh automatically when new notifications arrive.</p>
    </div>
  )
}
