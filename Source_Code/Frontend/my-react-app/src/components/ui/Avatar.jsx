import { initials } from '../../utils/format'

export default function Avatar({ user, size, className = '' }) {
  const cls = `avatar ${size === 'lg' ? 'lg' : ''} ${className}`
  if (user?.profilePhoto) return <img src={user.profilePhoto} alt="" className={cls} />
  return <span className={cls} aria-hidden>{initials(user?.username)}</span>
}
