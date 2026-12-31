import { useState } from 'react'
import toast from 'react-hot-toast'
import { Ban, CheckCircle2, Pencil, UserPlus, Users as UsersIcon } from 'lucide-react'
import { admin } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Avatar from '../../components/ui/Avatar'
import Button from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import DataTable from '../../components/ui/DataTable'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/ui/PageHeader'
import Pagination from '../../components/ui/Pagination'
import Tabs from '../../components/ui/Tabs'
import PasswordInput from '../../components/forms/PasswordInput'
import { Badge, RoleBadge } from '../../components/ui/Badge'
import { Input, Select } from '../../components/ui/Field'
import { EmptyState, ErrorState } from '../../components/ui/EmptyState'
import { formatDate, timeAgo } from '../../utils/format'
import { isEmail, isIndianMobile, isStrongPassword } from '../../utils/validators'

const ROLES = ['citizen', 'officer', 'worker', 'admin']
const TITLES = { officer: 'Officers', worker: 'Workers' }
const BLANK = { username: '', email: '', password: '', role: 'officer', departmentId: '', mobileNumber: '' }

export default function Users({ fixedRole }) {
  useTitle(TITLES[fixedRole] || 'Users')
  const { user: me } = useAuth()
  const [tab, setTab] = useState('')
  const [page, setPage] = useState(1)
  const [dept, setDept] = useState('')
  const role = fixedRole || tab
  const depts = useQuery(() => admin.departments(), [])
  const { data, loading, error, refetch } = useQuery(() => admin.users({ role, departmentId: dept, page, limit: 15 }), [role, dept, page])
  const [modal, setModal] = useState(null) // 'create' | { edit: user }
  const [form, setForm] = useState(BLANK)
  const [errs, setErrs] = useState({})
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState('')
  const deptName = (id) => depts.data?.departments?.find((d) => d._id === id)?.name
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const needsDept = ['officer', 'worker'].includes(form.role)

  const openCreate = () => { setForm({ ...BLANK, role: fixedRole || 'officer' }); setErrs({}); setServerErr(''); setModal('create') }
  const openEdit = (u) => { setForm({ ...BLANK, role: u.role, departmentId: u.departmentId || '' }); setErrs({}); setServerErr(''); setModal({ edit: u }) }

  const toggleBlock = async (u) => {
    try { await admin.updateUser(u._id, { isBlocked: !u.isBlocked }); toast.success(u.isBlocked ? 'User unblocked' : 'User blocked'); refetch() } catch (e) { toast.error(e.message) }
  }
  const submit = async () => {
    const x = {}
    if (modal === 'create') {
      if (form.username.trim().length < 2) x.username = 'Enter a name'
      if (!isEmail(form.email)) x.email = 'Enter a valid email'
      if (!isStrongPassword(form.password)) x.password = '8+ characters with a letter and a digit'
      if (form.mobileNumber && !isIndianMobile(form.mobileNumber)) x.mobileNumber = 'Invalid Indian mobile number'
    }
    if (needsDept && !form.departmentId) x.departmentId = 'Department is required for officers and workers'
    setErrs(x)
    if (Object.keys(x).length) return
    setBusy(true); setServerErr('')
    try {
      if (modal === 'create') {
        await admin.createUser({ username: form.username.trim(), email: form.email.trim(), password: form.password, role: form.role, departmentId: needsDept ? form.departmentId : undefined, mobileNumber: form.mobileNumber.trim() || undefined })
        toast.success('User created')
      } else {
        await admin.updateUser(modal.edit._id, { role: form.role, departmentId: form.departmentId || null })
        toast.success('User updated')
      }
      setModal(null); refetch()
    } catch (e) { setServerErr(e.message); setErrs(e.fieldErrors || {}) } finally { setBusy(false) }
  }

  const columns = [
    { key: 'user', header: 'User', render: (u) => <div className="row"><Avatar user={u} /><div style={{ minWidth: 0 }}><div className="cell-title truncate">{u.username}</div><div className="small muted truncate">{u.email}</div></div></div> },
    { key: 'role', header: 'Role', render: (u) => <RoleBadge role={u.role} /> },
    { key: 'dept', header: 'Department', render: (u) => deptName(u.departmentId) || <span className="muted">—</span> },
    { key: 'state', header: 'Status', render: (u) => (u.isBlocked ? <Badge tone="danger">Blocked</Badge> : u.role === 'worker' ? <Badge tone={u.workerStatus === 'available' ? 'success' : u.workerStatus === 'busy' ? 'warning' : 'neutral'}>{(u.workerStatus || 'unknown').replaceAll('_', ' ')}</Badge> : <Badge tone="success">Active</Badge>) },
    { key: 'seen', header: 'Last seen', render: (u) => <span className="muted">{u.lastSeen ? timeAgo(u.lastSeen) : '—'}</span> },
    { key: 'created', header: 'Joined', render: (u) => <span className="muted">{formatDate(u.createdAt)}</span> },
    { key: 'actions', header: '', align: 'right', render: (u) => (
      <div className="row-sm" style={{ justifyContent: 'flex-end' }}>
        <Button size="sm" variant="secondary" icon={Pencil} onClick={() => openEdit(u)}>Edit</Button>
        <Button size="sm" variant={u.isBlocked ? 'secondary' : 'ghost'} icon={u.isBlocked ? CheckCircle2 : Ban} disabled={u._id === me._id} onClick={() => toggleBlock(u)}>{u.isBlocked ? 'Unblock' : 'Block'}</Button>
      </div>) },
  ]

  return (
    <div>
      <PageHeader title={TITLES[fixedRole] || 'Users'} subtitle="Create staff accounts, assign departments and block access." actions={<Button icon={UserPlus} onClick={openCreate}>{fixedRole ? `Add ${fixedRole}` : 'Add user'}</Button>} />
      <Card className="table-card">
        {!fixedRole && <div style={{ padding: '0 16px' }}><Tabs value={tab} onChange={(v) => { setTab(v); setPage(1) }} tabs={[{ value: '', label: 'All' }, ...ROLES.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) + 's' }))]} /></div>}
        <div className="toolbar" style={{ padding: 16, borderBottom: '1px solid var(--border-soft)' }}>
          <select className="select" value={dept} onChange={(e) => { setDept(e.target.value); setPage(1) }} aria-label="Department"><option value="">All departments</option>{depts.data?.departments?.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select>
        </div>
        {error ? <ErrorState error={error} onRetry={refetch} /> : <DataTable columns={columns} rows={data?.users} loading={loading} empty={<EmptyState icon={UsersIcon} title="No users found" />} />}
        <Pagination pagination={data?.pagination} onPage={setPage} />
      </Card>

      <Modal open={!!modal} onClose={() => !busy && setModal(null)} busy={busy} title={modal === 'create' ? 'Create user' : `Edit ${modal?.edit?.username || ''}`}
        footer={<><Button variant="secondary" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button loading={busy} onClick={submit}>{modal === 'create' ? 'Create user' : 'Save changes'}</Button></>}>
        <div className="stack">
          {serverErr && <Notice tone="danger">{serverErr}</Notice>}
          {modal === 'create' && (
            <>
              <Input label="Full name" required value={form.username} onChange={set('username')} error={errs.username} />
              <Input label="Email" required type="email" value={form.email} onChange={set('email')} error={errs.email} />
              <PasswordInput label="Temporary password" value={form.password} onChange={set('password')} error={errs.password} />
              <Input label="Mobile" value={form.mobileNumber} onChange={set('mobileNumber')} error={errs.mobileNumber} placeholder="Optional" />
            </>
          )}
          <Select label="Role" value={form.role} onChange={set('role')}>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</Select>
          {(needsDept || modal?.edit) && (
            <Select label="Department" required={needsDept} value={form.departmentId} onChange={set('departmentId')} error={errs.departmentId} hint={needsDept ? 'Officers and workers only see their own department’s complaints.' : undefined}>
              <option value="">{needsDept ? 'Select a department…' : 'None'}</option>
              {depts.data?.departments?.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </Select>
          )}
        </div>
      </Modal>
    </div>
  )
}
