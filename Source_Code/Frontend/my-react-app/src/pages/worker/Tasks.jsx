import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ListChecks, Search } from 'lucide-react'
import { worker } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Chips from '../../components/ui/Chips'
import PageHeader from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonCard } from '../../components/ui/Skeleton'
import TaskCard from '../../components/dashboard/TaskCard'
import CompleteModal from '../../components/dashboard/CompleteModal'

const FILTERS = [
  { value: '', label: 'All' }, { value: 'Assigned', label: 'Assigned' }, { value: 'In_Progress', label: 'In progress' },
  { value: 'Completed', label: 'Awaiting verification' }, { value: 'Resolved', label: 'Resolved' },
]

export default function Tasks() {
  useTitle('My tasks')
  const [sp, setSp] = useSearchParams()
  const { tick } = useNotifications()
  const [status, setStatus] = useState('')
  const [completing, setCompleting] = useState(null)
  const q = sp.get('q') || ''
  const focus = sp.get('focus')
  const { data, loading, error, refetch } = useQuery(() => worker.complaints({ status }), [status, tick])
  const rows = useMemo(() => (data?.complaints || []).filter((t) => !q || `${t.ticketId} ${t.description}`.toLowerCase().includes(q.toLowerCase())), [data, q])

  return (
    <div className="stack-lg">
      <PageHeader title="My tasks" subtitle="Every complaint assigned to you, newest activity first." />
      <div className="row-wrap between">
        <Chips options={FILTERS} value={status} onChange={setStatus} />
        <div className="toolbar"><div className="input-wrap"><span className="lead"><Search size={16} /></span>
          <input className="input" placeholder="Search tasks…" value={q} onChange={(e) => { const n = new URLSearchParams(sp); if (e.target.value) n.set('q', e.target.value); else n.delete('q'); setSp(n, { replace: true }) }} aria-label="Search tasks" /></div></div>
      </div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading && !data ? <SkeletonCard lines={4} /> : rows.length === 0 ? (
        <Card><EmptyState icon={ListChecks} title="No tasks found">{status || q ? 'Try a different filter.' : 'Assignments from your officer will show up here.'}</EmptyState></Card>
      ) : (
        <div className="grid grid-2">{rows.map((t) => <TaskCard key={t._id} task={t} onChanged={refetch} onComplete={setCompleting} defaultOpen={focus === t._id} />)}</div>
      )}
      <CompleteModal task={completing} onClose={() => setCompleting(null)} onDone={refetch} />
    </div>
  )
}
