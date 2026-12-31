import { Skeleton, SkeletonCard } from '../ui/Skeleton'

export default function RouteLoader({ full = false }) {
  if (full) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }} role="status" aria-label="Loading">
        <span className="spinner spinner-lg" />
      </div>
    )
  }
  return (
    <div className="stack" role="status" aria-label="Loading page">
      <Skeleton h={30} w={260} />
      <div className="grid grid-4"><SkeletonCard lines={1} /><SkeletonCard lines={1} /><SkeletonCard lines={1} /><SkeletonCard lines={1} /></div>
      <SkeletonCard lines={5} />
    </div>
  )
}
