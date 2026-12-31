import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Bell } from 'lucide-react'
import { NotificationContext } from './notification-context'
import { notifications } from '../services/api'
import { connectSocket } from '../services/socket'

/**
 * Holds the most recent notifications for the bell menu, the unread count and a `tick`
 * that increments on every live event so dashboards can refresh themselves.
 */
export default function NotificationProvider({ children }) {
  const [items, setItems] = useState([])
  const [unread, setUnread] = useState(0)
  const [tick, setTick] = useState(0)
  const [live, setLive] = useState('connecting')
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(() => {
    return notifications.list({ limit: 20 })
      .then((d) => { setItems(d.notifications || []); setUnread(d.unreadCount || 0) })
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => connectSocket({
    onStatus: setLive,
    onNotification: (n) => {
      setItems((prev) => [n, ...prev.filter((x) => x._id !== n._id)].slice(0, 30))
      setUnread((u) => u + 1)
      setTick((t) => t + 1)
      toast.custom((t) => (
        <div className={`toast-card ${t.visible ? 'in' : 'out'}`}>
          <span className="toast-ic"><Bell size={16} /></span>
          <div>
            <b>{n.title}</b>
            <p>{n.message}</p>
          </div>
        </div>
      ), { duration: 5000, id: n._id })
    },
  }), [])

  const markRead = useCallback(async (id) => {
    const target = items.find((n) => n._id === id)
    if (!target || target.isRead) return
    setItems((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)))
    setUnread((u) => Math.max(0, u - 1))
    try { await notifications.markRead(id) } catch { load() }
    setTick((t) => t + 1)
  }, [items, load])

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })))
    setUnread(0)
    try { await notifications.markAllRead() } catch { load() }
    setTick((t) => t + 1)
  }, [load])

  const value = useMemo(
    () => ({ items, unread, tick, live, loaded, markRead, markAllRead, reload: load }),
    [items, unread, tick, live, loaded, markRead, markAllRead, load]
  )
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}
