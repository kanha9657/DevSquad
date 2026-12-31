import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, LogOut, Settings, UserRound } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useClickOutside } from '../../hooks/useClickOutside'
import Avatar from '../ui/Avatar'
import { RoleBadge } from '../ui/Badge'

export default function UserMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const navigate = useNavigate()
  useClickOutside(ref, () => setOpen(false), open)

  return (
    <div className="menu-wrap" ref={ref}>
      <button className="user-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Account menu">
        <Avatar user={user} />
        <span className="user-name strong small" style={{ maxWidth: 120 }}><span className="truncate" style={{ display: 'block' }}>{user.username}</span></span>
        <ChevronDown size={15} className="muted" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu" initial={{ opacity: 0, scale: 0.96, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.15 }}>
            <div className="menu-head">
              <div className="strong truncate">{user.username}</div>
              <div className="small muted truncate" style={{ marginBottom: 6 }}>{user.email}</div>
              <RoleBadge role={user.role} />
            </div>
            <button className="menu-item" onClick={() => { setOpen(false); navigate('/profile') }}><UserRound size={17} /> My profile</button>
            <button className="menu-item" onClick={() => { setOpen(false); navigate('/profile#settings') }}><Settings size={17} /> Account settings</button>
            <button className="menu-item danger" onClick={() => { setOpen(false); logout() }}><LogOut size={17} /> Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
