import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { BrainCircuit, CheckCircle2, Copy, Fingerprint, ShieldAlert, UserCheck } from 'lucide-react'
import { officer } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import { Card, CardHeader } from '../../components/ui/Card'
import StatCard from '../../components/ui/StatCard'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { Badge, PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { SkeletonCard } from '../../components/ui/Skeleton'
import DonutChart from '../../components/charts/DonutChart'
import BarCard from '../../components/charts/BarCard'
import ConfidenceMeter from '../../components/ai/ConfidenceMeter'
import { AI_MIN_CONFIDENCE, DUPLICATE_THRESHOLD, PRIORITIES } from '../../utils/constants'
import { PRIORITY_META } from '../../utils/status'
import { formatPct, hoursToText, truncate } from '../../utils/format'

const RISK_TONE = { Low: 'success', Medium: 'warning', High: 'danger' }

/** Aggregates ONLY real aiAssessment data from the latest complaints in the officer's scope. */
export default function AiInsights() {
  useTitle('AI intelligence')
  const { user } = useAuth()
  const { tick } = useNotifications()
  const { data, loading, error, refetch } = useQuery(() => officer.complaints({ limit: 50 }), [tick])
  const list = useMemo(() => data?.complaints || [], [data])

  const m = useMemo(() => {
    const done = list.filter((c) => c.aiAssessment?.status === 'completed')
    const failed = list.filter((c) => c.aiAssessment?.status === 'failed')
    const waiting = list.length - done.length - failed.length
    const confs = done
  .map((c) => c.aiAssessment?.selfConfidence)
  .filter(
    (v) =>
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= 0 &&
      v <= 1
  )
    const avg = confs.length ? confs.reduce((t, v) => t + v, 0) / confs.length : null
    const bucket = (lo, hi) => confs.filter((v) => v >= lo && v < hi).length
    const risk = { Low: 0, Medium: 0, High: 0 }
    done.forEach((c) => { const r = c.aiAssessment.slaEstimate?.risk; if (r) risk[r] += 1 })
    const prio = Object.fromEntries(PRIORITIES.map((p) => [p, 0]))
    done.forEach((c) => { if (c.aiAssessment.priority) prio[c.aiAssessment.priority] += 1 })
    return {
      done, failed, waiting, avg,
      review: list.filter((c) => c.aiAssessment?.requiresHumanReview),
      dups: done.filter((c) => (c.aiAssessment.duplicateProbability || 0) >= DUPLICATE_THRESHOLD || c.incidentId),
      sensitive: list.filter((c) => c.aiAssessment?.isSensitive || c.aiAssessment?.identityHiding),
      lowConf: confs.filter((v) => v < AI_MIN_CONFIDENCE).length,
      conf: [{ name: `<${AI_MIN_CONFIDENCE * 100}%`, value: bucket(0, AI_MIN_CONFIDENCE), color: '#d97706' }, { name: `${AI_MIN_CONFIDENCE * 100}–80%`, value: bucket(AI_MIN_CONFIDENCE, 0.8), color: '#2563eb' }, { name: '80–100%', value: confs.filter((v) => v >= 0.8).length, color: '#16a34a' }],
      risk, prio,
      mismatch: done.filter((c) => c.aiAssessment.priority && c.aiAssessment.priority !== c.priority).length,
    }
  }, [list])

  const base = `/${user.role}/grievances`
  const total = data?.pagination?.total ?? 0

  return (
    <div className="stack-lg">
      <PageHeader title="AI intelligence" subtitle="What the agent pipeline concluded about your complaints — straight from stored assessments." />
      <Notice tone="violet" title="Real data only">These figures are computed from the AI assessments saved by the backend for your {list.length} most recent complaints{total > list.length ? ` (of ${total})` : ''}. Nothing is simulated.</Notice>
      {error && <ErrorState error={error} onRetry={refetch} />}

      <div className="grid grid-4">
        <StatCard icon={BrainCircuit} label="Analysed by AI" value={m.done.length} loading={loading && !data} tone="violet" hint={m.failed.length ? `${m.failed.length} failed · ${m.waiting} pending` : `${m.waiting} pending`} />
       <StatCard
  icon={Fingerprint}
  label="Avg. agent self-confidence"
  value={m.avg == null ? '—' : formatPct(m.avg)}
  loading={loading && !data}
  tone="teal"
  hint={`${m.lowConf} below ${AI_MIN_CONFIDENCE * 100}%`}
/>
        <StatCard icon={UserCheck} label="Human review flagged" value={m.review.length} loading={loading && !data} tone="warning" />
        <StatCard icon={Copy} label="Duplicates / incidents" value={m.dups.length} loading={loading && !data} tone="navy" hint={`≥${DUPLICATE_THRESHOLD * 100}% similarity`} />
      </div>

      {!loading && list.length > 0 && m.done.length === 0 && <Notice tone="warning" title="No completed AI assessments yet">Complaints are only analysed if the AI service is running and reachable from the backend. Check <span className="mono">AI_SERVICE_URL</span> and that the Python service is started.</Notice>}

      <div className="grid grid-3">
        <Card><CardHeader title="Confidence distribution" /><div className="card-body"><DonutChart data={m.conf} centerValue={m.done.length} centerLabel="Assessed" /></div></Card>
        <Card><CardHeader title="AI priority predictions" /><div className="card-body"><BarCard data={PRIORITIES.map((p) => ({ name: p, value: m.prio[p], color: PRIORITY_META[p].color }))} height={220} /><p className="tiny muted" style={{ marginTop: 8 }}>{m.mismatch} complaint{m.mismatch === 1 ? '' : 's'} currently carry a different priority than the AI suggested.</p></div></Card>
        <Card><CardHeader title="SLA risk (AI estimate)" /><div className="card-body"><DonutChart data={[{ name: 'Low', value: m.risk.Low, color: '#16a34a' }, { name: 'Medium', value: m.risk.Medium, color: '#d97706' }, { name: 'High', value: m.risk.High, color: '#dc2626' }]} centerValue={m.risk.Low + m.risk.Medium + m.risk.High} centerLabel="Estimated" /></div></Card>
      </div>

      <div>
        <h2 style={{ marginBottom: 12 }}>Needs human review</h2>
        {loading && !data ? <SkeletonCard lines={4} /> : m.review.length === 0 ? <Card><EmptyState icon={CheckCircle2} title="Nothing flagged">No recent complaints are flagged for human review.</EmptyState></Card> : (
          <div className="grid grid-2">
            {m.review.slice(0, 8).map((c, i) => {
              const ai = c.aiAssessment
              return (
                <motion.div key={c._id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <Link to={`${base}/${c._id}`} className="card card-pad card-hover stack-sm" style={{ color: 'inherit', display: 'flex' }}>
                    <div className="row between"><span className="mono small strong">{c.ticketId}</span><div className="row-sm"><PriorityBadge priority={c.priority} /><StatusBadge status={c.status} /></div></div>
                    {ai.status === 'failed' ? <div className="row-sm small" style={{ color: 'var(--danger)', fontWeight: 600 }}><ShieldAlert size={15} />AI analysis failed — manual review</div> : <p className="small clamp-2">{ai.summary || truncate(c.description, 120)}</p>}
                     {ai.status === 'completed' && (
    <ConfidenceMeter value={ai.selfConfidence} />
  )}
                    <div className="row-sm" style={{ flexWrap: 'wrap' }}>
                      {ai.slaEstimate && <Badge tone={RISK_TONE[ai.slaEstimate.risk]} dot={false}>SLA {ai.slaEstimate.risk} · {hoursToText(ai.slaEstimate.estimatedHours)}</Badge>}
                      {ai.isSensitive && <Badge tone="violet" dot={false}>Sensitive</Badge>}
                      {ai.identityHiding && <Badge tone="violet" dot={false}>Identity protected</Badge>}
                    </div>
                  </Link>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
