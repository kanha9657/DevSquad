import { useId } from 'react'

/** Sahayak AI agent mark: a gradient ring around a shield, with a spark (like a "meta-assistant" button). */
export default function AgentLogo({ size = 40, pulse = false, className = '' }) {
  const id = useId().replace(/:/g, '')
  return (
    <span className={`agent-logo ${pulse ? 'pulse' : ''} ${className}`} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <defs>
          <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2dd4bf" /><stop offset="0.5" stopColor="#3b82f6" /><stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
          <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#60a5fa" /><stop offset="1" stopColor="#2563eb" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="47" fill="#0e2240" />
        <circle cx="50" cy="50" r="40" fill="none" stroke={`url(#r${id})`} strokeWidth="9" />
        <path d="M50 28 34 35v13c0 11 7 18 16 22 9-4 16-11 16-22V35L50 28Z" fill={`url(#s${id})`} />
        <path d="m42 49 6 6 11-12" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M77 14l2.6 6.4L86 23l-6.4 2.6L77 32l-2.6-6.4L68 23l6.4-2.6L77 14Z" fill="#5eead4" />
      </svg>
    </span>
  )
}
