import { Suspense, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import NotificationProvider from '../../context/NotificationProvider'
import RouteLoader from '../common/RouteLoader'
import AgentFab from '../chat/AgentFab'
import OutboxSync from '../common/OutboxSync'
import { useAuth } from '../../hooks/useAuth'

const readCollapsed = () => {
  try { return localStorage.getItem('sahayak.sidebar') === '1' } catch { return false }
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const { user } = useAuth()

  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem('sahayak.sidebar', c ? '0' : '1') } catch { /* private mode */ }
    return !c
  })

  return (
    <NotificationProvider>
      <div className="shell">
        <Sidebar collapsed={collapsed} open={open} onToggleCollapse={toggle} onNavigate={() => setOpen(false)} />
        {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} aria-hidden />}
        <div className={`main-col ${collapsed ? 'collapsed' : ''}`}>
          <Topbar onMenu={() => setOpen(true)} />
          <main className="content" id="main">
            {user.role === 'citizen' && <OutboxSync user={user} />}
            <motion.div key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
              <Suspense fallback={<RouteLoader />}><Outlet /></Suspense>
            </motion.div>
          </main>
        </div>
        {user.role === 'citizen' && pathname !== '/citizen/submit' && <AgentFab />}
      </div>
    </NotificationProvider>
  )
}
