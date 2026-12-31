import { PRIORITY_META, STATUS_META, statusLabel } from '../../utils/status'

export function Badge({ tone = 'neutral', dot = true, children, className = '' }) {
  return <span className={`badge badge-${tone} ${dot ? '' : 'no-dot'} ${className}`}>{children}</span>
}

export function StatusBadge({ status }) {
  const meta = STATUS_META[status]
  return <Badge tone={meta?.tone || 'neutral'}>{statusLabel(status)}</Badge>
}

export function PriorityBadge({ priority }) {
  if (!priority) return <span className="muted">—</span>
  return <Badge tone={PRIORITY_META[priority]?.tone || 'neutral'}>{priority}</Badge>
}

export function RoleBadge({ role }) {
  const tone = { admin: 'navy', officer: 'info', worker: 'teal', citizen: 'neutral' }[role] || 'neutral'
  return <Badge tone={tone} dot={false} className="" >{role ? role[0].toUpperCase() + role.slice(1) : '—'}</Badge>
}
