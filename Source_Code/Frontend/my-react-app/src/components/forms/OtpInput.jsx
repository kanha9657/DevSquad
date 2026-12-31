import { useRef } from 'react'

export default function OtpInput({ value, onChange, length = 6, disabled }) {
  const refs = useRef([])
  const digits = Array.from({ length }, (_, i) => value[i] || '')
  const set = (i, ch) => {
    const next = digits.slice()
    next[i] = ch
    onChange(next.join(''))
  }
  return (
    <div className="otp-row" role="group" aria-label="One-time password">
      {digits.map((d, i) => (
        <input
          key={i} ref={(el) => { refs.current[i] = el }} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={1} value={d} disabled={disabled} aria-label={`Digit ${i + 1}`}
          onChange={(e) => {
            const ch = e.target.value.replace(/\D/g, '').slice(-1)
            set(i, ch)
            if (ch && i < length - 1) refs.current[i + 1]?.focus()
          }}
          onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus() }}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
            if (t) { e.preventDefault(); onChange(t); refs.current[Math.min(t.length, length - 1)]?.focus() }
          }}
        />
      ))}
    </div>
  )
}
