export function Skeleton({ h = 14, w = '100%', r, style, className = '' }) {
  return <div className={`skeleton ${className}`} style={{ height: h, width: w, borderRadius: r, ...style }} />
}

export function SkeletonCard({ lines = 3 }) {
  return (
    <div className="card card-pad stack-sm">
      <Skeleton h={18} w="40%" />
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} w={`${92 - i * 14}%`} />)}
    </div>
  )
}

export function SkeletonStat() {
  return (
    <div className="card stat">
      <Skeleton h={42} w={42} r={12} />
      <div style={{ flex: 1 }} className="stack-sm">
        <Skeleton h={12} w="55%" />
        <Skeleton h={26} w="40%" />
      </div>
    </div>
  )
}

export function SkeletonList({ rows = 4 }) {
  return (
    <div className="list">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="list-item">
          <Skeleton h={38} w={38} r={11} />
          <div style={{ flex: 1 }} className="stack-sm"><Skeleton h={13} w="60%" /><Skeleton h={11} w="35%" /></div>
          <Skeleton h={22} w={80} r={999} />
        </div>
      ))}
    </div>
  )
}
