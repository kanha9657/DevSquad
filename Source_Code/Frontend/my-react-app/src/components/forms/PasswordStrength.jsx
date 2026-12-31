import { Check, Circle } from 'lucide-react'
import { passwordChecks, passwordScore } from '../../utils/validators'

const COLORS = ['#e2e8f0', '#dc2626', '#d97706', '#16a34a', '#0d9488']

export default function PasswordStrength({ value }) {
  if (!value) return null
  const score = passwordScore(value)
  return (
    <div>
      <div className="strength" aria-hidden>{[1, 2, 3, 4].map((i) => <i key={i} style={{ background: i <= score ? COLORS[score] : undefined }} />)}</div>
      <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        {passwordChecks(value).map((c) => (
          <li key={c.label} className="tiny" style={{ color: c.ok ? 'var(--success)' : 'var(--muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
            {c.ok ? <Check size={12} /> : <Circle size={10} />}{c.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
