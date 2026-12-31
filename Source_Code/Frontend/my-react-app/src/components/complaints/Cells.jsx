import { BrainCircuit, ShieldAlert, UserCheck } from 'lucide-react'
import { remainingText, slaProgress } from '../../utils/format'
import { AI_MIN_CONFIDENCE } from '../../utils/constants'

/** Compact AI indicator for tables, using only stored values. */
export function AiCell({ ai }) {
  if (!ai?.status) return <span className="muted small">Pending</span>
  if (ai.status === 'failed') return <span className="row-sm small" style={{ color: 'var(--danger)', fontWeight: 600 }}><ShieldAlert size={14} />Failed</span>
  const low = typeof ai.confidence === 'number' && ai.confidence < AI_MIN_CONFIDENCE
  return (
    <span className="row-sm small" style={{ fontWeight: 600 }}>
      <BrainCircuit size={14} color="#7c3aed" />
      {typeof ai.confidence === 'number' ? `${Math.round(ai.confidence * 100)}%` : '—'}
      {ai.requiresHumanReview && <span title={low ? 'Low confidence — human review' : 'Human review required'} style={{ display: 'inline-flex', color: 'var(--warning)' }}><UserCheck size={14} /></span>}
    </span>
  )
}

export function DeadlineCell({ complaint }) {
  const closed = ['Resolved', 'Completed', 'Rejected'].includes(complaint.status)
  const p = slaProgress(complaint)
  if (!p || closed) return <span className="muted">—</span>
  return <span className="small" style={{ fontWeight: 600, color: p.overdue ? 'var(--danger)' : p.pct > 0.75 ? 'var(--warning)' : 'var(--text)' }}>{remainingText(p.remainingMs)}</span>
}
