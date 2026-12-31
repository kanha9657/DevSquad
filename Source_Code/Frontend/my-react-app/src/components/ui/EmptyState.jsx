import { AlertTriangle, Inbox } from 'lucide-react'
import Button from './Button'

export function EmptyState({ icon: Icon = Inbox, title, children, action }) {
  return (
    <div className="empty">
      <div className="empty-art"><Icon size={32} /></div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ error, onRetry, title = 'Something went wrong' }) {
  return (
    <div className="empty error" role="alert">
      <div className="empty-art"><AlertTriangle size={32} /></div>
      <h3>{title}</h3>
      <p>{error?.message || 'We could not load this section.'}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  )
}
