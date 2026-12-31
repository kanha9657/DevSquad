import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Menu, Search } from 'lucide-react'
import Breadcrumbs from './Breadcrumbs'
import NotificationBell from './NotificationBell'
import UserMenu from './UserMenu'
import { useAuth } from '../../hooks/useAuth'
import { searchPath } from '../../utils/paths'

export default function Topbar({ onMenu }) {
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  const { user } = useAuth()

  const submit = (e) => {
    e.preventDefault()
    if (!q.trim()) return
    navigate(searchPath(user.role, q))
    setQ('')
  }

  return (
    <header className="topbar">
      <button className="icon-btn mobile-only" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
      <div style={{ minWidth: 0, flex: '0 1 auto' }}><Breadcrumbs /></div>
      <div className="topbar-actions">
        <form className="topbar-search" onSubmit={submit} role="search">
          <div className="input-wrap">
            <span className="lead"><Search size={17} /></span>
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ticket ID…" aria-label="Search by ticket ID" />
          </div>
        </form>
        <NotificationBell />
        <UserMenu />
      </div>
    </header>
  )
}
