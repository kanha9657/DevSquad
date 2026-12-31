import { ShieldCheck } from 'lucide-react'
import { Card, CardHeader } from '../ui/Card'
import { Badge } from '../ui/Badge'
import { formatDateTime } from '../../utils/format'

const OUTCOMES = {
  NO_RED_FLAGS: { label: 'No red flags', tone: 'teal' },
  MORE_EVIDENCE_NEEDED: { label: 'More evidence needed', tone: 'warning' },
  NEEDS_REVIEW: { label: 'Needs review', tone: 'danger' },
}

function List({ title, items }) {
  if (!items?.length) return null
  return (
    <div>
      <div className="label" style={{ marginBottom: 4 }}>{title}</div>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{items.map((text, i) => <li key={i}>{text}</li>)}</ul>
    </div>
  )
}

export default function RepairCheck({ check }) {
  const outcome = OUTCOMES[check.outcome] || OUTCOMES.NEEDS_REVIEW
  const ai = check.change_summary

  return (
    <Card>
      <CardHeader title="Repair photo check" icon={ShieldCheck} />
      <div className="card-body stack-sm">
        <div className="row between">
          <Badge tone={outcome.tone}>{outcome.label}</Badge>
          {check.checkedAt && <span className="tiny muted">Checked {formatDateTime(check.checkedAt)}</span>}
        </div>
        <List title="What matched" items={check.matched} />
        <List title="What looks suspicious" items={check.suspicious} />
        <List title="Evidence still needed" items={check.needs_evidence} />
        <List title="What is uncertain" items={check.uncertain} />
        {ai && (
          <>
            <List title="Visible changes (AI description)" items={ai.visible_changes} />
            <List title="Still unclear (AI description)" items={ai.still_unclear} />
            <p className="small">Problem still visible? <b>{(ai.issue_visible_after || 'cannot_tell').replace('_', ' ')}</b> (AI opinion)</p>
          </>
        )}
        <p className="tiny muted">This check cannot prove that a repair happened. Compare the photos and decide.</p>
      </div>
    </Card>
  )
}
