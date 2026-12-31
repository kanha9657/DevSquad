import { Clock3, Hourglass } from 'lucide-react'
import ProgressBar from '../ui/ProgressBar'
import { Badge } from '../ui/Badge'
import { formatDateTime, hoursToText, remainingText, slaProgress } from '../../utils/format'

const RISK_TONE = { Low: 'success', Medium: 'warning', High: 'danger' }

/** Combines the AI's SLA estimate with the real deadline set at approval. */
export default function SlaTracker({ estimate, complaint }) {
  const prog = slaProgress(complaint)
  const closed = ['Resolved', 'Completed', 'Rejected'].includes(complaint?.status)
  return (
    <div className="stack-sm">
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <span className="row-sm strong"><Hourglass size={16} className="muted" />AI estimate: {estimate ? hoursToText(estimate.estimatedHours) : 'not provided'}</span>
        {estimate?.risk && <Badge tone={RISK_TONE[estimate.risk]}>{estimate.risk} SLA risk</Badge>}
      </div>
      {prog ? (
        <>
          <ProgressBar value={closed ? 1 : prog.pct} tone={closed ? 'success' : prog.overdue ? 'danger' : prog.pct > 0.75 ? 'warning' : ''} label="Time elapsed against deadline" />
          <div className="row between small muted">
            <span className="row-sm"><Clock3 size={14} />Deadline {formatDateTime(complaint.deadline)}</span>
            {!closed && <b style={{ color: prog.overdue ? 'var(--danger)' : 'var(--text)' }}>{remainingText(prog.remainingMs)}</b>}
          </div>
        </>
      ) : (
        <p className="small muted">A deadline is set when the complaint is approved.</p>
      )}
    </div>
  )
}
