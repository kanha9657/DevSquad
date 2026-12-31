import { AlertTriangle, CheckCircle2, Info, ShieldAlert, Sparkles } from 'lucide-react'

const ICONS = { info: Info, warning: AlertTriangle, danger: ShieldAlert, success: CheckCircle2, violet: Sparkles }

export default function Notice({ tone = 'info', title, children, className = '' }) {
  const Icon = ICONS[tone] || Info
  return (
    <div className={`notice ${tone === 'info' ? '' : tone} ${className}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon size={18} />
      <div>
        {title && <b style={{ display: 'block' }}>{title}</b>}
        {children}
      </div>
    </div>
  )
}
