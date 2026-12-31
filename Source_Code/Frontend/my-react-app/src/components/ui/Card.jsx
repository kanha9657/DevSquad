export function Card({ className = '', pad = false, hover = false, flush = false, children, ...props }) {
  const cls = ['card', pad && 'card-pad', hover && 'card-hover', flush && 'card-flush', className].filter(Boolean).join(' ')
  return <div className={cls} {...props}>{children}</div>
}

export function CardHeader({ title, icon: Icon, action, subtitle }) {
  return (
    <div className="card-head">
      <div>
        <h3>{Icon && <Icon size={18} className="muted" />}{title}</h3>
        {subtitle && <p className="muted small" style={{ marginTop: 2 }}>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function CardBody({ className = '', children }) {
  return <div className={`card-body ${className}`}>{children}</div>
}
