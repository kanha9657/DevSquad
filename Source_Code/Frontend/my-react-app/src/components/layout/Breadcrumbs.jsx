import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, Home } from 'lucide-react'
import { CRUMB_LABELS } from '../../routes/navigation'
import { ROLE_HOME } from '../../utils/constants'
import { useAuth } from '../../hooks/useAuth'

const isId = (s) => /^[a-f\d]{24}$/i.test(s)

export default function Breadcrumbs() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const segments = pathname.split('/').filter(Boolean)
  const all = segments.map((seg, i) => {
    const isRoleRoot = i === 0 && ROLE_HOME[seg]
    return {
      label: isId(seg) ? 'Details' : CRUMB_LABELS[seg] || seg,
      to: isRoleRoot ? ROLE_HOME[seg] : `/${segments.slice(0, i + 1).join('/')}`,
      last: i === segments.length - 1,
    }
  })
  // On /role/dashboard the role root and "Dashboard" point at the same page, so show it once.
  const crumbs = segments[1] === 'dashboard' ? all.slice(1) : all
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <Link to={ROLE_HOME[user?.role] || '/'} aria-label="Home"><Home size={15} /></Link>
      {crumbs.map((c, i) => (
        <span key={`${i}-${c.to}`} className="row-sm" style={{ gap: 6, minWidth: 0 }}>
          <ChevronRight size={14} />
          {c.last ? <span className="current truncate">{c.label}</span> : <Link to={c.to} className="truncate">{c.label}</Link>}
        </span>
      ))}
    </nav>
  )
}
