import { useState } from 'react'
import toast from 'react-hot-toast'
import { Pencil, Plus, Tags } from 'lucide-react'
import { admin } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import { Badge, PriorityBadge } from '../../components/ui/Badge'
import { Input, Select, Switch, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { PRIORITIES } from '../../utils/constants'

const BLANK = { name: '', description: '', departmentId: '', defaultPriority: 'Medium', slaHours: 72, isSensitive: false, identityHiding: false, autoResolveAllowed: false, requiresHumanReview: false, isActive: true }

export default function Categories() {
  useTitle('Categories')
  const { data, loading, error, refetch } = useQuery(() => admin.categories(), [])
  const depts = useQuery(() => admin.departments(), [])
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errs, setErrs] = useState({})
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const flag = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  const open = (c) => { setForm(c ? { ...BLANK, ...c, departmentId: c.departmentId?._id || c.departmentId || '' } : BLANK); setErrs({}); setServerErr(''); setModal(c ? { edit: c } : 'create') }
  const submit = async () => {
    const x = {}
    if (form.name.trim().length < 2) x.name = 'Name must be at least 2 characters'
    if (!form.departmentId) x.departmentId = 'Choose the responsible department'
    const sla = Number(form.slaHours)
    if (!(sla >= 1 && sla <= 24 * 365)) x.slaHours = 'SLA must be between 1 and 8760 hours'
    setErrs(x)
    if (Object.keys(x).length) return
    setBusy(true); setServerErr('')
    const body = { name: form.name.trim(), description: form.description, departmentId: form.departmentId, defaultPriority: form.defaultPriority, slaHours: sla, isSensitive: form.isSensitive, identityHiding: form.identityHiding, autoResolveAllowed: form.autoResolveAllowed, requiresHumanReview: form.requiresHumanReview, isActive: form.isActive }
    try {
      if (modal === 'create') await admin.createCategory(body); else await admin.updateCategory(modal.edit._id, body)
      toast.success('Category saved'); setModal(null); refetch()
    } catch (e) { setServerErr(e.message); setErrs(e.fieldErrors || {}) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'name', header: 'Category', render: (c) => <div><div className="cell-title">{c.name}</div><div className="small muted clamp-2">{c.description}</div></div> },
    { key: 'dept', header: 'Department', render: (c) => c.departmentId?.name || '—' },
    { key: 'p', header: 'Default priority', render: (c) => <PriorityBadge priority={c.defaultPriority} /> },
    { key: 'sla', header: 'SLA', render: (c) => `${c.slaHours} h` },
    { key: 'policy', header: 'Policy', render: (c) => <div className="row-sm" style={{ flexWrap: 'wrap' }}>{c.isSensitive && <Badge tone="violet" dot={false}>Sensitive</Badge>}{c.identityHiding && <Badge tone="violet" dot={false}>Identity hidden</Badge>}{c.requiresHumanReview && <Badge tone="warning" dot={false}>Human review</Badge>}{!c.isSensitive && !c.identityHiding && !c.requiresHumanReview && <span className="muted">Standard</span>}</div> },
    { key: 'active', header: 'Status', render: (c) => <Badge tone={c.isActive ? 'success' : 'neutral'}>{c.isActive ? 'Active' : 'Inactive'}</Badge> },
    { key: 'a', header: '', align: 'right', render: (c) => <Button size="sm" variant="secondary" icon={Pencil} onClick={() => open(c)}>Edit</Button> },
  ]

  return (
    <div>
      <PageHeader title="Categories" subtitle="Categories decide routing, SLA and how sensitively a complaint is handled." actions={<Button icon={Plus} onClick={() => open()}>New category</Button>} />
      <Card className="table-card">
        {error ? <ErrorState error={error} onRetry={refetch} /> : <DataTable columns={columns} rows={data?.categories} loading={loading} empty={<EmptyState icon={Tags} title="No categories yet">Create a department, then add categories that route to it.</EmptyState>} />}
      </Card>
      <Modal open={!!modal} onClose={() => !busy && setModal(null)} busy={busy} size="lg" title={modal === 'create' ? 'New category' : 'Edit category'}
        footer={<><Button variant="secondary" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button loading={busy} onClick={submit}>Save</Button></>}>
        <div className="stack">
          {serverErr && <Notice tone="danger">{serverErr}</Notice>}
          <div className="form-grid">
            <Input label="Name" required value={form.name} onChange={set('name')} error={errs.name} />
            <Select label="Department" required value={form.departmentId} onChange={set('departmentId')} error={errs.departmentId}><option value="">Select…</option>{depts.data?.departments?.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</Select>
            <Select label="Default priority" value={form.defaultPriority} onChange={set('defaultPriority')}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select>
            <Input label="SLA (hours)" type="number" min="1" value={form.slaHours} onChange={set('slaHours')} error={errs.slaHours} />
            <Textarea label="Description" className="span-2" rows={2} maxLength={500} value={form.description} onChange={set('description')} />
          </div>
          <div className="grid grid-2">
            <Switch label="Sensitive category" checked={form.isSensitive} onChange={flag('isSensitive')} />
            <Switch label="Hide citizen identity" checked={form.identityHiding} onChange={flag('identityHiding')} />
            <Switch label="Always require human review" checked={form.requiresHumanReview} onChange={flag('requiresHumanReview')} />
            <Switch label="Auto-resolve allowed" checked={form.autoResolveAllowed} onChange={flag('autoResolveAllowed')} />
            <Switch label="Active (visible to citizens)" checked={form.isActive} onChange={flag('isActive')} />
          </div>
          <Notice tone="violet">Policy can only tighten handling: sensitive or identity-hiding categories always force human review, regardless of what the AI suggests.</Notice>
        </div>
      </Modal>
    </div>
  )
}
