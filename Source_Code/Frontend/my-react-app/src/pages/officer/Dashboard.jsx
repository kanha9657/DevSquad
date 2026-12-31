import DepartmentTasks from '../../components/complaints/DepartmentTasks'

import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  AlertOctagon,
  ArrowRight,
  BadgeCheck,
  BrainCircuit,
  ClipboardCheck,
  Flame,
  Hammer,
  Siren,
  Timer,
  UserCheck,
} from 'lucide-react'

import { officer } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'

import { Card, CardHeader } from '../../components/ui/Card'
import StatCard from '../../components/ui/StatCard'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { SkeletonList } from '../../components/ui/Skeleton'

import DonutChart from '../../components/charts/DonutChart'
import BarCard from '../../components/charts/BarCard'
import { AiCell, DeadlineCell } from '../../components/complaints/Cells'

import {
  firstName,
  hoursToText,
  timeAgo,
  truncate,
  slaProgress,
} from '../../utils/format'

import { PRIORITY_META, STATUS_META } from '../../utils/status'
import { PRIORITIES } from '../../utils/constants'


function Queue({ title, icon, items, loading, empty, to, viewAll }) {
  return (
    <Card flush>
      <CardHeader
        title={title}
        icon={icon}
        action={
          viewAll && (
            <Link to={viewAll} className="small strong">
              View all <ArrowRight size={13} style={{ verticalAlign: -2 }} />
            </Link>
          )
        }
      />

      {loading ? (
        <SkeletonList rows={3} />
      ) : items.length === 0 ? (
        <EmptyState icon={BadgeCheck} title={empty} />
      ) : (
        <div>
          {items.map((c) => (
            <Link
              key={c._id}
              to={`${to}/${c._id}`}
              className="queue-item"
            >
              <div className="grow">
                <div className="row-sm" style={{ marginBottom: 2 }}>
                  <span className="mono small strong">{c.ticketId}</span>
                  <PriorityBadge priority={c.priority} />
                </div>

                <div className="truncate list-title">
                  {truncate(c.description, 80)}
                </div>

                <div className="small muted">
                  {c.categoryId?.name || '—'} · {timeAgo(c.createdAt)}
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <AiCell ai={c.aiAssessment} />
                <div style={{ marginTop: 4 }}>
                  <DeadlineCell complaint={c} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Card>
  )
}


export default function OfficerDashboard() {
  useTitle('Officer dashboard')

  const { user } = useAuth()
  const { items: notifs, tick } = useNotifications()

  const a = useQuery(() => officer.analytics(), [tick])

  const pending = useQuery(
    () => officer.complaints({ status: 'Pending_Review', limit: 6 }),
    [tick]
  )

  const critical = useQuery(
    () => officer.complaints({ priority: 'Critical', limit: 5 }),
    [tick]
  )

  const flagged = useQuery(
    () => officer.complaints({ flagged: 'true', limit: 5 }),
    [tick]
  )

  const recent = useQuery(
    () => officer.complaints({ limit: 50 }),
    [tick]
  )

  const s = a.data?.byStatus || {}
  const p = a.data?.byPriority || {}

  const active =
    (s.Assigned || 0) +
    (s.In_Progress || 0) +
    (s.Reopened || 0)


  // --------------------------------------------
  // AGENT SELF-CONFIDENCE CALCULATIONS
  // --------------------------------------------

  const confidenceStats = useMemo(() => {
    const complaints = recent.data?.complaints || []

    const scores = complaints
      .map((complaint) => complaint.aiAssessment?.selfConfidence)
      .filter(
        (score) =>
          typeof score === 'number' &&
          Number.isFinite(score) &&
          score >= 0 &&
          score <= 1
      )

    if (scores.length === 0) {
      return {
        average: null,
        below60: null,
        scoredCount: 0,
      }
    }

    const average =
      scores.reduce((total, score) => total + score, 0) /
      scores.length

    const below60 = scores.filter((score) => score < 0.6).length

    return {
      average,
      below60,
      scoredCount: scores.length,
    }
  }, [recent.data])


  // --------------------------------------------
  // SLA WATCH
  // --------------------------------------------

  const slaWatch = useMemo(
    () =>
      (recent.data?.complaints || [])
        .filter(
          (c) =>
            ['Approved', 'Assigned', 'In_Progress', 'Reopened'].includes(
              c.status
            ) && c.deadline
        )
        .map((c) => ({ c, p: slaProgress(c) }))
        .sort((x, y) => x.p.remainingMs - y.p.remainingMs)
        .slice(0, 5),
    [recent.data]
  )


  // --------------------------------------------
  // CHART DATA
  // --------------------------------------------

  const statusData = Object.entries(s).map(([k, v]) => ({
    name: STATUS_META[k]?.label || k,
    value: v,
    color:
      {
        info: '#2563eb',
        violet: '#7c3aed',
        warning: '#d97706',
        teal: '#14b8a6',
        success: '#16a34a',
        danger: '#dc2626',
      }[STATUS_META[k]?.tone] || '#94a3b8',
  }))

  const prioData = PRIORITIES.map((k) => ({
    name: k,
    value: p[k] || 0,
    color: PRIORITY_META[k].color,
  }))


  return (
    <div className="stack-lg">

      {/* WELCOME SECTION */}

      <motion.div
        className="welcome"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div>
          <h1>Good to see you, {firstName(user.username)}</h1>

          <p>
            {a.data
              ? `${s.Pending_Review || 0} complaints await your review${
                  a.data.overdue
                    ? ` and ${a.data.overdue} are past their deadline`
                    : ''
                }.`
              : 'Loading your operations overview…'}
          </p>
        </div>

        <Link to="/officer/grievances" className="btn btn-teal">
          Open grievance queue <ArrowRight size={16} />
        </Link>
      </motion.div>


      {a.error && (
        <ErrorState error={a.error} onRetry={a.refetch} />
      )}


      {/* STATISTICS */}

      <div className="grid grid-4">

        <StatCard
          icon={ClipboardCheck}
          label="Pending review"
          value={s.Pending_Review || 0}
          loading={a.loading && !a.data}
          tone="warning"
          to="/officer/grievances"
          hint="Waiting for a decision"
        />

        <StatCard
          icon={Hammer}
          label="Active cases"
          value={active}
          loading={a.loading && !a.data}
          tone="teal"
          hint="Assigned / in progress"
        />

        <StatCard
          icon={Flame}
          label="High priority"
          value={p.High || 0}
          loading={a.loading && !a.data}
          tone="warning"
        />

        <StatCard
          icon={AlertOctagon}
          label="Critical"
          value={p.Critical || 0}
          loading={a.loading && !a.data}
          tone="danger"
        />

        <StatCard
          icon={BadgeCheck}
          label="Resolved"
          value={s.Resolved || 0}
          loading={a.loading && !a.data}
          tone="success"
        />

        <StatCard
          icon={Timer}
          label="SLA overdue"
          value={a.data?.overdue ?? 0}
          loading={a.loading && !a.data}
          tone="danger"
          hint="Past deadline, still open"
        />

        <StatCard
          icon={Siren}
          label="Open incidents"
          value={a.data?.openIncidents ?? 0}
          loading={a.loading && !a.data}
          tone="violet"
          to="/officer/incidents"
        />

        <StatCard
          icon={UserCheck}
          label="Avg. resolution"
          value={
            a.data?.averageResolutionHours == null
              ? '—'
              : hoursToText(a.data.averageResolutionHours)
          }
          loading={a.loading && !a.data}
          tone="navy"
          hint={
            a.data?.averageRating
              ? `Avg. rating ${a.data.averageRating.toFixed(1)} (${a.data.ratedCount})`
              : 'No ratings yet'
          }
        />

        {/* NEW: AVERAGE AGENT SELF-CONFIDENCE */}

        <StatCard
          icon={BrainCircuit}
          label="Avg. agent self-confidence"
          value={
            confidenceStats.average == null
              ? '—'
              : `${(confidenceStats.average * 100).toFixed(1)}%`
          }
          loading={recent.loading && !recent.data}
          tone="violet"
          hint={
            confidenceStats.scoredCount > 0
              ? `Based on ${confidenceStats.scoredCount} scored complaints in the latest 50`
              : 'No agent confidence scores available'
          }
        />

        {/* NEW: BELOW 60% */}

        <StatCard
          icon={AlertOctagon}
          label="Below 60% confidence"
          value={
            confidenceStats.below60 == null
              ? '—'
              : confidenceStats.below60
          }
          loading={recent.loading && !recent.data}
          tone="warning"
          hint={
            confidenceStats.scoredCount > 0
              ? `Out of ${confidenceStats.scoredCount} scored complaints`
              : 'No scored complaints available'
          }
        />

      </div>


      {/* MAIN DASHBOARD */}

      <div className="grid grid-main">

        <div className="stack-lg">

          <Queue
            title="Review queue"
            icon={ClipboardCheck}
            items={pending.data?.complaints || []}
            loading={pending.loading && !pending.data}
            empty="Queue is clear — nothing awaiting review"
            to="/officer/grievances"
            viewAll="/officer/grievances?status=Pending_Review"
          />

          <Queue
            title="Critical priority"
            icon={AlertOctagon}
            items={critical.data?.complaints || []}
            loading={critical.loading && !critical.data}
            empty="No critical complaints"
            to="/officer/grievances"
          />

          <Queue
            title="Flagged by AI for human review"
            icon={BrainCircuit}
            items={flagged.data?.complaints || []}
            loading={flagged.loading && !flagged.data}
            empty="No complaints flagged"
            to="/officer/grievances"
            viewAll="/officer/ai-insights"
          />

        </div>


        <div className="stack-lg">

          <Card>
            <CardHeader title="Cases by status" />
            <div className="card-body">
              <DonutChart data={statusData} centerLabel="Cases" />
            </div>
          </Card>

          <Card>
            <CardHeader title="Priority distribution" />
            <div className="card-body">
              <BarCard data={prioData} height={200} />
            </div>
          </Card>


          {/* SLA WATCH */}

          <Card flush>
            <CardHeader
              title="SLA watch"
              icon={Timer}
              subtitle="Open cases closest to their deadline"
            />

            {recent.loading && !recent.data ? (
              <SkeletonList rows={3} />
            ) : slaWatch.length === 0 ? (
              <EmptyState
                icon={Timer}
                title="No deadlines to watch"
              />
            ) : (
              <div className="list">
                {slaWatch.map(({ c }) => (
                  <Link
                    key={c._id}
                    to={`/officer/grievances/${c._id}`}
                    className="list-item"
                  >
                    <div className="grow">
                      <div className="mono small strong">
                        {c.ticketId}
                      </div>
                      <div className="small muted truncate">
                        {c.categoryId?.name}
                      </div>
                    </div>

                    <StatusBadge status={c.status} />
                    <DeadlineCell complaint={c} />
                  </Link>
                ))}
              </div>
            )}
          </Card>


          {/* RECENT ACTIVITY */}

          <Card flush>
            <CardHeader
              title="Recent activity"
              subtitle="Live notifications for you"
            />

            {notifs.length === 0 ? (
              <EmptyState title="No activity yet" />
            ) : (
              <div className="list">
                {notifs.slice(0, 4).map((n) => (
                  <div key={n._id} className="list-item">
                    <span
                      className={`notif-dot ${n.isRead ? 'read' : ''}`}
                    />

                    <div className="grow">
                      <div className="list-title">{n.title}</div>
                      <div className="small muted clamp-2">
                        {n.message}
                      </div>
                    </div>

                    <span className="tiny subtle">
                      {timeAgo(n.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

        </div>
      </div>
      <DepartmentTasks />
    </div>
  )
}
