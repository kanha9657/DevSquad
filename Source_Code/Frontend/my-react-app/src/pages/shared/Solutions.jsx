import { useState } from 'react'
import toast from 'react-hot-toast'
import { Lightbulb, Plus, ThumbsDown, ThumbsUp } from 'lucide-react'
import { solutions } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import { Input, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { SkeletonCard } from '../../components/ui/Skeleton'
import { Badge } from '../../components/ui/Badge'
import { timeAgo } from '../../utils/format'

export default function Solutions() {
  useTitle('Knowledge base')
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState('')
  const [local, setLocal] = useState({}) // id -> updated solution after a reaction
  const { data, loading, error, refetch } = useQuery(() => solutions.list({ page, limit: 10, category }), [page, category])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ category: '', solution: '' })
  const [busy, setBusy] = useState(false)

  const react = async (s, kind) => {
    try {
      const r = await solutions[kind](s._id)
      setLocal((l) => ({ ...l, [s._id]: { ...r.solution, myReaction: r.myReaction } }))
    } catch (e) { toast.error(e.message) }
  }
  const create = async () => {
    setBusy(true)
    try {
      await solutions.create({ category: form.category.trim(), solution: form.solution.trim() })
      toast.success('Solution published')
      setOpen(false); setForm({ category: '', solution: '' }); refetch()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="stack-lg">
      <PageHeader title="Knowledge base" subtitle="Practical, community-rated solutions to common civic problems."
        actions={user.role === 'admin' && <Button icon={Plus} onClick={() => setOpen(true)}>Publish solution</Button>} />
      <div className="toolbar"><input className="input" placeholder="Filter by category (exact)…" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }} aria-label="Filter by category" /></div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : loading && !data ? <SkeletonCard lines={4} /> : !data?.solutions?.length ? (
        <Card><EmptyState icon={Lightbulb} title="No solutions published yet">{user.role === 'admin' ? 'Publish the first solution to help citizens self-serve.' : 'Check back soon.'}</EmptyState></Card>
      ) : (
        <div className="stack">
          {data.solutions.map((raw) => {
            const s = { ...raw, ...(local[raw._id] || {}) }
            return (
              <Card key={s._id} pad className="stack-sm">
                <div className="row between"><Badge tone="teal" dot={false}>{s.category}</Badge><span className="tiny muted">by {s.name} · {timeAgo(s.createdAt)}</span></div>
                <p style={{ whiteSpace: 'pre-wrap' }}>{s.solution}</p>
                <div className="row-sm">
                  <Button size="sm" variant={s.myReaction === 'like' ? 'teal' : 'secondary'} icon={ThumbsUp} onClick={() => react(s, 'like')}>{s.likes ?? 0}</Button>
                  <Button size="sm" variant={s.myReaction === 'dislike' ? 'danger' : 'secondary'} icon={ThumbsDown} onClick={() => react(s, 'dislike')}>{s.dislikes ?? 0}</Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      <Card className="table-card"><Pagination pagination={data?.pagination} onPage={setPage} /></Card>

      <Modal open={open} onClose={() => setOpen(false)} busy={busy} title="Publish a solution" subtitle="Visible to every signed-in user."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button loading={busy} onClick={create} disabled={form.category.trim().length < 2 || form.solution.trim().length < 10}>Publish</Button></>}>
        <div className="stack">
          <Notice>Category is free text (2–100 chars); the solution needs at least 10 characters.</Notice>
          <Input label="Category" required value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} placeholder="e.g. Water Supply" />
          <Textarea label="Solution" required rows={6} value={form.solution} onChange={(e) => setForm((f) => ({ ...f, solution: e.target.value }))} />
        </div>
      </Modal>
    </div>
  )
}
