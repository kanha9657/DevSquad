import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, ClipboardCheck, Cog, UserCheck } from 'lucide-react'
import { notifications } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import Chips from '../../components/ui/Chips'
import { Card } from '../../components/ui/Card'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonList } from '../../components/ui/Skeleton'
import { Badge } from '../../components/ui/Badge'
import { formatDateTime, timeAgo } from '../../utils/format'
import { NOTIFICATION_GROUPS } from '../../utils/status'
import { notificationPath } from '../../utils/paths'

const iconFor = (type) => (NOTIFICATION_GROUPS.assignments.includes(type) ? UserCheck : type === 'system' ? Cog : ClipboardCheck)
const labelFor = (type) => (NOTIFICATION_GROUPS.assignments.includes(type) ? 'Assignment' : type === 'system' ? 'System' : 'Update')

export default function Notifications() {
  useTitle('Notifications')
  const navigate = useNavigate()
  const { user } = useAuth()
  const { tick, unread, markRead, markAllRead, live } = useNotifications()
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('all')
  const unreadOnly = filter === 'unread'
  const { data, loading, error, refetch } = useQuery(() => notifications.list({ page, limit: 15, unread: unreadOnly ? 'true' : undefined }), [page, unreadOnly, tick])

  const rows = (data?.notifications || []).filter((n) => !NOTIFICATION_GROUPS[filter] || NOTIFICATION_GROUPS[filter].includes(n.type))

  const open = (n) => {
    markRead(n._id)
    const to = notificationPath(user.role, n)
    if (to) navigate(to)
  }

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle={<span>{unread ? `${unread} unread` : 'You are all caught up'} · <span style={{ color: live === 'connected' ? 'var(--success)' : 'var(--muted)' }}>{live === 'connected' ? '● Live updates on' : '○ Reconnecting…'}</span></span>}
        actions={<Button variant="secondary" icon={CheckCheck} onClick={markAllRead} disabled={!unread}>Mark all as read</Button>}
      />
      <div style={{ marginBottom: 16 }}>
        <Chips value={filter} onChange={(v) => { setFilter(v); setPage(1) }} options={[
          { value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: unread || undefined },
          { value: 'updates', label: 'Updates' }, { value: 'assignments', label: 'Assignments' }, { value: 'system', label: 'System' },
        ]} />
      </div>
      <Card flush>
        {error ? <ErrorState error={error} onRetry={refetch} /> : loading && !data ? <SkeletonList rows={6} /> : rows.length === 0 ? (
          <EmptyState icon={Bell} title={unreadOnly ? 'No unread notifications' : 'No notifications here'}>Updates about grievances, assignments and payments appear here in real time.</EmptyState>
        ) : (
          <div className="list">
            {rows.map((n) => {
              const Icon = iconFor(n.type)
              return (
                <button key={n._id} className="list-item clickable" onClick={() => open(n)} style={{ width: '100%', textAlign: 'left', background: n.isRead ? '#fff' : '#f3f7ff', border: 0, borderBottom: '1px solid var(--border-soft)', font: 'inherit' }}>
                  <div className="list-icon"><Icon size={18} /></div>
                  <div className="grow">
                    <div className="row-sm"><span className="list-title">{n.title}</span>{!n.isRead && <Badge tone="info" dot={false}>New</Badge>}</div>
                    <div className="small muted">{n.message}</div>
                    <div className="tiny subtle" title={formatDateTime(n.createdAt)}>{labelFor(n.type)} · {timeAgo(n.createdAt)}</div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
        <Pagination pagination={data?.pagination} onPage={setPage} />
      </Card>
    </div>
  )
}
