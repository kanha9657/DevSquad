import { ROLE_HOME } from './constants'

/** Where a given role views a single complaint. */
export const complaintPath = (role, id) => {
  switch (role) {
    case 'citizen': return `/citizen/grievances/${id}`
    case 'officer': return `/officer/grievances/${id}`
    case 'admin': return `/admin/grievances/${id}`
    case 'worker': return `/worker/tasks?focus=${id}`
    default: return ROLE_HOME[role] || '/'
  }
}

/** Where tapping a notification should go (complaint, or the withdrawals page for payout notices). */
export const notificationPath = (role, n) => {
  if (n.complaintId) return complaintPath(role, n.complaintId)
  if (/withdrawal/i.test(n.title || '')) return role === 'worker' ? '/worker/withdrawals' : role === 'admin' ? '/admin/withdrawals' : null
  return null
}

export const searchPath = (role, q) => {
  const enc = encodeURIComponent(q.trim())
  switch (role) {
    case 'citizen': return `/citizen/track?ticket=${enc}`
    case 'officer': return `/officer/grievances?q=${enc}`
    case 'admin': return `/admin/grievances?q=${enc}`
    case 'worker': return `/worker/tasks?q=${enc}`
    default: return '/'
  }
}
