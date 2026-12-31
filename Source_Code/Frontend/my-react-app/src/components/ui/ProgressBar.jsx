export default function ProgressBar({ value = 0, tone = '', label }) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100)
  return (
    <div className={`progress ${tone}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${pct}%`, transition: 'width .6s cubic-bezier(.22,1,.36,1)' }} />
    </div>
  )
}
