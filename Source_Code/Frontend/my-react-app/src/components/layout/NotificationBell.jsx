import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, CheckCheck } from 'lucide-react'
import { useNotifications } from '../../hooks/useNotifications'
import { useAuth } from '../../hooks/useAuth'
import { useClickOutside } from '../../hooks/useClickOutside'
import { timeAgo } from '../../utils/format'
import { notificationPath } from '../../utils/paths'

export default function NotificationBell() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const navigate = useNavigate()
  const { user } = useAuth()
  const { items, unread, markRead, markAllRead, live } = useNotifications()
  useClickOutside(ref, () => setOpen(false), open)

  const openItem = (n) => {
    markRead(n._id)
    setOpen(false)
    const to = notificationPath(user.role, n)
    if (to) navigate(to)
  }

  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
        <Bell size={19} />
        {unread > 0 && <span className="dot-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu notif-menu" initial={{ opacity: 0, scale: 0.96, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: -4 }} transition={{ duration: 0.15 }}>
            <div className="row between" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-soft)' }}>
              <div>
                <b>Notifications</b>
                <div className="tiny muted">{live === 'connected' ? '● Live' : '○ Reconnecting…'}</div>
              </div>
              {unread > 0 && <button className="link-btn small" onClick={markAllRead}><CheckCheck size={14} style={{ verticalAlign: -2 }} /> Mark all read</button>}
            </div>
            <div className="notif-list">
              {items.length === 0 && <div className="empty" style={{ padding: 30 }}><p>You're all caught up.</p></div>}
              {items.slice(0, 7).map((n) => (
                <button key={n._id} className={`notif-item ${n.isRead ? '' : 'unread'}`} onClick={() => openItem(n)}>
                  <span className={`notif-dot ${n.isRead ? 'read' : ''}`} />
                  <span style={{ minWidth: 0 }}>
                    <b style={{ display: 'block', fontSize: 13.5 }}>{n.title}</b>
                    <span className="small muted clamp-2" style={{ display: 'block' }}>{n.message}</span>
                    <span className="tiny subtle">{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              ))}
            </div>
            <div style={{ padding: 10, textAlign: 'center', borderTop: '1px solid var(--border-soft)' }}>
              <Link to="/notifications" onClick={() => setOpen(false)} className="small strong">View all notifications</Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
