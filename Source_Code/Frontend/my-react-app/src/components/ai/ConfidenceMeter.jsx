import { motion } from 'framer-motion'
import { AI_MIN_CONFIDENCE } from '../../utils/constants'

const colorFor = (v) => (v >= 0.8 ? '#16a34a' : v >= AI_MIN_CONFIDENCE ? '#2563eb' : '#d97706')

/** Ring + threshold bar for a real 0..1 confidence value coming from the AI service. */
export default function ConfidenceMeter({ value }) {
  if (typeof value !== 'number') return <span className="muted">Not reported</span>
  const r = 34
  const c = 2 * Math.PI * r
  const color = colorFor(value)
  const label = value >= 0.8 ? 'High confidence' : value >= AI_MIN_CONFIDENCE ? 'Moderate confidence' : 'Low confidence'
  return (
    <div className="meter">
      <div className="meter-ring" role="img" aria-label={`Confidence ${Math.round(value * 100)} percent`}>
        <svg width="84" height="84" viewBox="0 0 84 84">
          <circle cx="42" cy="42" r={r} fill="none" stroke="#e8edf4" strokeWidth="9" />
          <motion.circle
            cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={c}
            initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value) }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        <div className="num">{Math.round(value * 100)}%</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="strong" style={{ color }}>{label}</div>
        <div className="meter-bar" style={{ marginTop: 10 }}>
          <span style={{ width: `${value * 100}%`, background: color, transition: 'width .8s cubic-bezier(.22,1,.36,1)' }} />
          <i className="threshold" style={{ left: `${AI_MIN_CONFIDENCE * 100}%` }} title={`Review threshold ${AI_MIN_CONFIDENCE * 100}%`} />
        </div>
        <div className="tiny muted" style={{ marginTop: 6 }}>Below {AI_MIN_CONFIDENCE * 100}% the backend always forces human review.</div>
      </div>
    </div>
  )
}
