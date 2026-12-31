import { useId } from 'react'
import { AlertCircle } from 'lucide-react'

function FieldShell({ id, label, required, hint, error, className = '', children }) {
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      {label && <label htmlFor={id}>{label}{required && <span className="req" aria-hidden>*</span>}</label>}
      {children}
      {error ? <span className="field-error" role="alert"><AlertCircle size={13} />{error}</span> : hint && <span className="hint">{hint}</span>}
    </div>
  )
}

export function Input({ label, error, hint, required, icon: Icon, trailing, className = '', id, ...props }) {
  const uid = useId()
  const fid = id || uid
  const input = <input id={fid} className="input" aria-invalid={!!error} required={required} {...props} />
  return (
    <FieldShell id={fid} label={label} required={required} hint={hint} error={error} className={className}>
      {Icon || trailing ? (
        <div className={`input-wrap ${Icon ? '' : 'no-lead'} ${trailing ? 'has-trail' : ''}`}>
          {Icon && <span className="lead"><Icon size={17} /></span>}
          {input}
          {trailing && <span className="trail">{trailing}</span>}
        </div>
      ) : input}
    </FieldShell>
  )
}

export function Select({ label, error, hint, required, className = '', id, children, ...props }) {
  const uid = useId()
  const fid = id || uid
  return (
    <FieldShell id={fid} label={label} required={required} hint={hint} error={error} className={className}>
      <select id={fid} className="select" aria-invalid={!!error} {...props}>{children}</select>
    </FieldShell>
  )
}

export function Textarea({ label, error, hint, required, className = '', id, counter, ...props }) {
  const uid = useId()
  const fid = id || uid
  return (
    <FieldShell id={fid} label={label} required={required} hint={counter != null ? undefined : hint} error={error} className={className}>
      <textarea id={fid} className="textarea" aria-invalid={!!error} {...props} />
      {counter != null && !error && (
        <div className="row between"><span className="hint">{hint}</span><span className="hint">{counter}</span></div>
      )}
    </FieldShell>
  )
}

export function Switch({ label, checked, onChange, ...props }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange?.(e.target.checked)} {...props} />
      <span>{label}</span>
    </label>
  )
}
