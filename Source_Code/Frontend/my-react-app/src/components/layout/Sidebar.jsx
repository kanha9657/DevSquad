import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { NAV } from '../../routes/navigation'
import { useAuth } from '../../hooks/useAuth'
import { useNotifications } from '../../hooks/useNotifications'

export default function Sidebar({ collapsed, open, onToggleCollapse, onNavigate }) {
  const { user } = useAuth()
  const { unread } = useNotifications()
  const items = NAV[user.role] || []
  const roleLabel = { citizen: 'Citizen portal', officer: 'Officer console', worker: 'Field worker', admin: 'Control center' }[user.role]

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${open ? 'open' : ''}`} aria-label="Primary navigation" style={{ width: undefined }}>
      <div className="sidebar-brand">
        <div className="brand-mark"><img src="/logo-icon.png" alt="" /></div>
        <div className="brand-name">Sahayak AI<small>{roleLabel}</small></div>
      </div>
      <nav className="sidebar-nav">
        {items.map((item, i) => item.group ? (
          <div key={`g${i}`} className="nav-group"><span>{item.group}</span></div>
        ) : (
          <NavLink key={item.to} to={item.to} onClick={onNavigate} title={collapsed ? item.label : undefined}
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                <item.icon size={19} />
                <span className="nav-label">{item.label}</span>
                {item.badge === 'notifications' && unread > 0 && <span className="nav-badge">{unread > 99 ? '99+' : unread}</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-foot desktop-only">
        <button className="collapse-btn" onClick={onToggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          <span className="collapse-label">Collapse</span>
        </button>
      </div>
    </aside>
  )
}
