import { Star } from 'lucide-react'

export default function Rating({ value = 0, onChange, size = 22, readOnly = false }) {
  return (
    <div className="rating" role={readOnly ? 'img' : 'radiogroup'} aria-label={`Rating ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n} type="button" disabled={readOnly} className={n <= value ? 'on' : ''}
          onClick={() => onChange?.(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`}
          style={readOnly ? { cursor: 'default' } : undefined}
        >
          <Star size={size} fill={n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  )
}
