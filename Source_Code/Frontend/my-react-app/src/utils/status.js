import {
  Inbox, Sparkles, ClipboardCheck, ThumbsUp, UserCheck, Hammer, PackageCheck,
  BadgeCheck, XCircle, Scale, RotateCcw,
} from 'lucide-react'

export const STATUS_META = {
  Submitted: { label: 'Submitted', tone: 'info', icon: Inbox, group: 'pending' },
  AI_Processing: { label: 'AI analysis', tone: 'violet', icon: Sparkles, group: 'pending' },
  Pending_Review: { label: 'Awaiting review', tone: 'warning', icon: ClipboardCheck, group: 'pending' },
  Approved: { label: 'Approved', tone: 'teal', icon: ThumbsUp, group: 'pending' },
  Assigned: { label: 'Assigned', tone: 'info', icon: UserCheck, group: 'progress' },
  In_Progress: { label: 'In progress', tone: 'info', icon: Hammer, group: 'progress' },
  Completed: { label: 'Work completed', tone: 'teal', icon: PackageCheck, group: 'progress' },
  Resolved: { label: 'Resolved', tone: 'success', icon: BadgeCheck, group: 'resolved' },
  Rejected: { label: 'Rejected', tone: 'danger', icon: XCircle, group: 'other' },
  Disputed: { label: 'Disputed', tone: 'warning', icon: Scale, group: 'other' },
  Reopened: { label: 'Reopened', tone: 'warning', icon: RotateCcw, group: 'progress' },
}

export const PRIORITY_META = {
  Low: { tone: 'neutral', color: '#94a3b8' },
  Medium: { tone: 'info', color: '#2563eb' },
  High: { tone: 'warning', color: '#d97706' },
  Critical: { tone: 'danger', color: '#dc2626' },
}

export const statusLabel = (s) => STATUS_META[s]?.label || (s || '').replaceAll('_', ' ')
export const statusGroup = (s) => STATUS_META[s]?.group || 'other'

/** The "happy path" used by the progress stepper. */
export const PIPELINE = [
  { key: 'Submitted', label: 'Submitted' },
  { key: 'AI_Processing', label: 'AI triage' },
  { key: 'Pending_Review', label: 'Officer review' },
  { key: 'Approved', label: 'Approved' },
  { key: 'Assigned', label: 'Assigned' },
  { key: 'In_Progress', label: 'In progress' },
  { key: 'Completed', label: 'Work done' },
  { key: 'Resolved', label: 'Resolved' },
]

/** Maps any status to a position on the pipeline. */
export const pipelineIndex = (status) => {
  const i = PIPELINE.findIndex((p) => p.key === status)
  if (i >= 0) return i
  if (status === 'Disputed') return PIPELINE.length - 1
  if (status === 'Reopened') return 3
  return 2 // Rejected stops at review/approval stage
}

/** Actions an officer/admin may take, mirroring backend TRANSITIONS + dedicated endpoints. */
export const officerActionsFor = (status) => {
  switch (status) {
    case 'Pending_Review':
      return [{ type: 'approve' }, { type: 'reject' }]
    case 'Approved':
      return [{ type: 'assign' }, { type: 'reject' }]
    case 'Assigned':
      return [{ type: 'assign', label: 'Reassign worker' }, { type: 'status', status: 'In_Progress', label: 'Mark in progress' }]
    case 'In_Progress':
      return [{ type: 'assign', label: 'Reassign worker' }]
    case 'Completed':
      return [{ type: 'status', status: 'Resolved', label: 'Verify & resolve', primary: true }, { type: 'status', status: 'In_Progress', label: 'Send back to worker' }]
    case 'Disputed':
      return [
        { type: 'status', status: 'Reopened', label: 'Reopen complaint', primary: true },
        { type: 'status', status: 'Resolved', label: 'Uphold resolution' },
        { type: 'reject', label: 'Reject dispute' },
      ]
    case 'Reopened':
      return [
        { type: 'assign', label: 'Assign worker' },
        { type: 'status', status: 'Pending_Review', label: 'Back to review' },
        { type: 'status', status: 'In_Progress', label: 'Mark in progress' },
      ]
    default:
      return []
  }
}

export const NOTIFICATION_GROUPS = {
  updates: ['complaint_submitted', 'status_update', 'complaint_completed', 'complaint_rejected', 'dispute_update', 'new_complaint'],
  assignments: ['complaint_assigned', 'worker_assignment'],
  system: ['system'],
}
