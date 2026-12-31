import { useState } from 'react'
import toast from 'react-hot-toast'
import { Building2, Pencil, Plus } from 'lucide-react'
import { admin } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Input, Switch, Textarea } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { isEmail } from '../../utils/validators'

const BLANK = { name: '', description: '', district: '', officeAddress: '', contactEmail: '', contactNumber: '', isActive: true }

export default function Departments() {
  useTitle('Departments')
  const { data, loading, error, refetch } = useQuery(() => admin.departments(), [])
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState(BLANK)
  const [errs, setErrs] = useState({})
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const open = (d) => { setForm(d ? { ...BLANK, ...d } : BLANK); setErrs({}); setServerErr(''); setModal(d ? { edit: d } : 'create') }
  const submit = async () => {
    const x = {}
    if (form.name.trim().length < 2) x.name = 'Name must be at least 2 characters'
    if (form.contactEmail && !isEmail(form.contactEmail)) x.contactEmail = 'Invalid email'
    setErrs(x)
    if (Object.keys(x).length) return
    setBusy(true); setServerErr('')
    const body = { name: form.name.trim(), description: form.description, district: form.district, officeAddress: form.officeAddress, contactEmail: form.contactEmail, contactNumber: form.contactNumber, isActive: form.isActive }
    try {
      if (modal === 'create') await admin.createDepartment(body); else await admin.updateDepartment(modal.edit._id, body)
      toast.success('Department saved'); setModal(null); refetch()
    } catch (e) { setServerErr(e.message); setErrs(e.fieldErrors || {}) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'name', header: 'Department', render: (d) => <div><div className="cell-title">{d.name}</div><div className="small muted clamp-2">{d.description}</div></div> },
    { key: 'district', header: 'District', render: (d) => d.district || '—' },
    { key: 'contact', header: 'Contact', render: (d) => <div className="small">{d.contactEmail || '—'}<div className="muted">{d.contactNumber}</div></div> },
    { key: 'active', header: 'Status', render: (d) => <Badge tone={d.isActive ? 'success' : 'neutral'}>{d.isActive ? 'Active' : 'Inactive'}</Badge> },
    { key: 'a', header: '', align: 'right', render: (d) => <Button size="sm" variant="secondary" icon={Pencil} onClick={() => open(d)}>Edit</Button> },
  ]

  return (
    <div>
      <PageHeader title="Departments" subtitle="Departments own categories, officers and workers." actions={<Button icon={Plus} onClick={() => open()}>New department</Button>} />
      <Card className="table-card">
        {error ? <ErrorState error={error} onRetry={refetch} /> : <DataTable columns={columns} rows={data?.departments} loading={loading} empty={<EmptyState icon={Building2} title="No departments yet">Create a department first, then categories, officers and workers.</EmptyState>} />}
      </Card>
      <Modal open={!!modal} onClose={() => !busy && setModal(null)} busy={busy} title={modal === 'create' ? 'New department' : 'Edit department'}
        footer={<><Button variant="secondary" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button loading={busy} onClick={submit}>Save</Button></>}>
        <div className="stack">
          {serverErr && <Notice tone="danger">{serverErr}</Notice>}
          <Input label="Name" required value={form.name} onChange={set('name')} error={errs.name} />
          <Textarea label="Description" rows={2} maxLength={500} value={form.description} onChange={set('description')} />
          <div className="form-grid">
            <Input label="District" value={form.district} onChange={set('district')} />
            <Input label="Contact number" value={form.contactNumber} onChange={set('contactNumber')} />
            <Input label="Contact email" className="span-2" value={form.contactEmail} onChange={set('contactEmail')} error={errs.contactEmail} />
            <Textarea label="Office address" className="span-2" rows={2} maxLength={300} value={form.officeAddress} onChange={set('officeAddress')} />
          </div>
          <Switch label="Active" checked={form.isActive} onChange={(v) => setForm((f) => ({ ...f, isActive: v }))} />
        </div>
      </Modal>
    </div>
  )
}
