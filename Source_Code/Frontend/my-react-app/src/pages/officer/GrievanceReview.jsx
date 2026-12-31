import DepartmentTasks from '../../components/complaints/DepartmentTasks'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AlertTriangle, ArrowLeft, Check, CheckCheck, HardHat, MapPin, Phone, RefreshCw, RotateCcw, Siren, Star, UserCog, X } from 'lucide-react'
import { admin, officer } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import { Input, Select, Textarea } from '../../components/ui/Field'
import { ErrorState } from '../../components/ui/EmptyState'
import { Badge, PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { SkeletonCard } from '../../components/ui/Skeleton'
import Pipeline from '../../components/complaints/Pipeline'
import Timeline from '../../components/complaints/Timeline'
import Gallery from '../../components/complaints/Gallery'
import Rating from '../../components/ui/Rating'
import AiAssessmentPanel from '../../components/ai/AiAssessmentPanel'
import RepairCheck from '../../components/complaints/RepairCheck'
import { formatDateTime, locationText, mapsLink } from '../../utils/format'
import { PRIORITIES } from '../../utils/constants'
import { officerActionsFor, statusLabel } from '../../utils/status'

const toIso = (local) => (local ? new Date(local).toISOString() : undefined)

export default function GrievanceReview({ mode = 'officer' }) {
  const isAdmin = mode === 'admin'
  const { id } = useParams()
  const { tick } = useNotifications()
  const c = useQuery(() => officer.complaint(id), [id, tick])
  const audit = useQuery(() => (isAdmin ? admin.auditLogs({ complaintId: id, limit: 100 }) : Promise.resolve(null)), [id, isAdmin, tick])
  const complaint = c.data?.complaint
  useTitle(complaint?.ticketId || 'Review grievance')

  const [action, setAction] = useState(null) // { type, status?, label? }
  const [form, setForm] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [reevalBusy, setReevalBusy] = useState(false)
  const [hotspotBusy, setHotspotBusy] = useState(false)
  const [hotspot, setHotspot] = useState(null)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const workers = useQuery(() => (action?.type === 'assign' && complaint
    ? officer.workers(isAdmin ? { departmentId: complaint.departmentId } : undefined) : Promise.resolve(null)), [action?.type, complaint?.departmentId])

  const open = (a) => {
    setAction(a)
    setErr(null)
    setForm({ priority: complaint.priority || '', amount: complaint.amount || '', deadline: '', note: '', reason: '', workerId: '' })
  }
  const close = () => { if (!busy) setAction(null) }

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      let msg
      const common = { priority: form.priority || undefined, amount: form.amount === '' ? undefined : Number(form.amount), deadline: toIso(form.deadline) }
      if (action.type === 'approve') msg = await officer.approve(id, { ...common, note: form.note || undefined })
      else if (action.type === 'reject') msg = await officer.reject(id, form.reason.trim())
      else if (action.type === 'assign') msg = await officer.assign(id, { workerId: form.workerId, ...common })
      else msg = await officer.setStatus(id, action.status, form.note)
      toast.success(msg.message || 'Updated')
      setAction(null)
      c.refetch(); audit.refetch()
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }

  const handleReevaluate = async () => {
    setReevalBusy(true)
    try {
      const token = localStorage.getItem('token')
      const baseUrl = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '')
      const res = await fetch(`${baseUrl}/complaints/${id}/reevaluate`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.message || data?.detail || 'Policy re-evaluation failed')

      const result = data?.data?.result
      toast.success(
        result?.updated
          ? `Policy updated: ${result.previous_version} → ${result.new_policy_version}`
          : result?.message || 'Already up to date'
      )
      c.refetch()
      audit.refetch()
    } catch (e) {
      toast.error(e.message || 'Failed to re-evaluate policy')
    } finally {
      setReevalBusy(false)
    }
  }

  const handleCheckHotspot = async () => {
    setHotspotBusy(true)
    try {
      const token = localStorage.getItem('token')
      const baseUrl = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '')
      const res = await fetch(`${baseUrl}/complaints/${id}/hotspot`, {
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.message || data?.detail || 'Hotspot check failed')
      setHotspot(data?.data || null)
      if (data?.data?.isHotspot) {
        toast.success(`Hotspot detected: ${data.data.complaintCount} recurring complaints`)
      } else {
        toast('No recurring hotspot found nearby', { icon: 'ℹ️' })
      }
    } catch (e) {
      toast.error(e.message || 'Failed to check recurring hotspot')
    } finally {
      setHotspotBusy(false)
    }
  }

  if (c.error) return <ErrorState error={c.error} onRetry={c.refetch} title={c.error.status === 404 ? 'Grievance not found or out of your scope' : undefined} />
  if (!complaint) return <div className="stack"><SkeletonCard lines={2} /><SkeletonCard lines={7} /></div>

  const actions = officerActionsFor(complaint.status)
  const ai = complaint.aiAssessment
  const maps = mapsLink(complaint.location)
  const incident = complaint.incidentId && typeof complaint.incidentId === 'object' ? complaint.incidentId : null
  // Matches the backend rule: accepting flagged evidence needs a written reason.
  const flagged = !!complaint.repairVerification && complaint.repairVerification.outcome !== 'NO_RED_FLAGS'
  const noteRequired = action?.type === 'status' && action.status === 'Resolved' && complaint.status === 'Completed'
    && (flagged || complaint.citizenConfirmation?.answer !== 'yes')
  const canSubmit = {
    approve: true,
    reject: (form.reason || '').trim().length >= 5,
    assign: !!form.workerId,
    status: !noteRequired || !!(form.note || '').trim(),
  }[action?.type]
  const workerList = workers.data?.workers
  const noWorkerEndpoint = workers.error?.status === 404

  return (
    <div className="stack-lg">
      <Link to={`/${mode}/grievances`} className="row-sm small strong"><ArrowLeft size={15} /> Back to queue</Link>

      <Card pad className="stack">
        <div className="row between" style={{ flexWrap: 'wrap' }}>
          <div>
            <div className="row-sm">
              <span className="code-pill">{complaint.ticketId}</span>
              <Badge tone="indigo" dot={false}>Policy {complaint.policyVersion || 'v1'}</Badge> {/* <-- Extension 01 */}
              {ai?.autoApproval?.executed || ai?.requiresHumanReview === false ? (
                <Badge tone="teal" dot={false}>AI Auto-Handled</Badge>
              ) : ai?.requiresHumanReview ? (
                <Badge tone="warning" dot={false}>Human review</Badge>
              ) : null}
              {(ai?.isSensitive || ai?.identityHiding) && <Badge tone="violet" dot={false}>Sensitive</Badge>}
            </div>
            <h1 style={{ marginTop: 8 }}>{complaint.categoryId?.name || 'Grievance'}</h1>
          </div>
          <div className="row-sm"><PriorityBadge priority={complaint.priority} /><StatusBadge status={complaint.status} /></div>
        </div>
        <Pipeline status={complaint.status} />
        {(ai?.autoApproval?.executed || ai?.requiresHumanReview === false) && (
          <Notice
            tone={complaint.status === 'Completed' || complaint.status === 'Resolved' ? 'success' : complaint.status === 'In_Progress' ? 'info' : 'teal'}
            title={
              complaint.status === 'Resolved'
                ? 'Resolved — AI auto-handled'
                : complaint.status === 'Completed'
                  ? 'Work completed by assigned worker'
                  : complaint.status === 'In_Progress'
                    ? 'Work in progress'
                    : complaint.status === 'Assigned'
                      ? 'Worker auto-assigned by AI agent'
                      : 'Auto-approved by AI agent'
            }
          >
            {complaint.assignedWorker?.username
              ? complaint.status === 'Completed' || complaint.status === 'Resolved'
                ? `AI agent assigned this normal complaint to ${complaint.assignedWorker.username}, and the work is now marked ${statusLabel(complaint.status).toLowerCase()}.`
                : complaint.status === 'In_Progress'
                  ? `${complaint.assignedWorker.username} is currently working on this complaint (auto-assigned by AI agent).`
                  : `AI agent automatically approved this normal complaint and assigned ${complaint.assignedWorker.username}.`
              : 'AI agent automatically approved this normal complaint without blocking on officer review. Waiting for an available worker.'}
          </Notice>
        )}
        {complaint.identityProtected && <Notice tone="violet" title="Citizen identity protected">This complaint is flagged as identity-sensitive. The citizen’s name and mobile number are hidden, and your access is audit-logged.</Notice>}
        {complaint.status === 'Completed' && !complaint.citizenConfirmation && (
          <Notice tone={complaint.followUp?.flaggedAt ? 'danger' : 'warning'} title={complaint.followUp?.flaggedAt ? 'Citizen has not replied: needs your attention' : 'Waiting for the citizen'}>
            {complaint.followUp?.reminders || 0} reminder(s) sent. No reply is not a confirmation that the problem is fixed.
          </Notice>
        )}
        {complaint.citizenConfirmation && <Notice tone="violet" title="Citizen’s answer: is it fixed?">{complaint.citizenConfirmation.answer.replace('_', ' ')}</Notice>}
        {complaint.status === 'Disputed' && <Notice tone="warning" title="Citizen dispute">{complaint.disputeReason || 'No reason recorded.'}</Notice>}
        {complaint.status === 'Rejected' && complaint.rejectReason && <Notice tone="danger" title="Rejection reason">{complaint.rejectReason}</Notice>}
      </Card>

      <div className="grid grid-main">
        <div className="stack-lg">
          <Card>
            <CardHeader title="Complaint" />
            <div className="card-body stack">
              <p style={{ whiteSpace: 'pre-wrap' }}>{complaint.description}</p>
              {complaint.images?.length > 0 && <div><div className="label" style={{ marginBottom: 8 }}>Citizen photos</div><Gallery images={complaint.images} label="Complaint photo" /></div>}
              {complaint.workImage && <div><div className="label" style={{ marginBottom: 8 }}>Worker completion photo</div><Gallery images={[complaint.workImage]} label="Completed work" /></div>}
              <hr className="divider" />
              <dl className="kv">
                <dt>Submitted</dt><dd>{formatDateTime(complaint.createdAt)}</dd>
                <dt>Citizen</dt><dd>{complaint.identityProtected ? 'Hidden (protected)' : complaint.citizenId?.username || '—'}</dd>
                {!complaint.identityProtected && complaint.mobileNumber && <><dt><Phone size={14} style={{ verticalAlign: -2 }} /> Contact</dt><dd>{complaint.mobileNumber}</dd></>}
                <dt><MapPin size={14} style={{ verticalAlign: -2 }} /> Location</dt>
                <dd>{locationText(complaint.location)}{complaint.location?.address && <div className="small muted" style={{ fontWeight: 450 }}>{complaint.location.address}</div>}{maps && <a href={maps} target="_blank" rel="noreferrer noopener" className="small">Open in Maps</a>}</dd>
                <dt>Language</dt><dd>{complaint.language}</dd>
                <dt>Assigned officer</dt><dd>{complaint.assignedOfficer?.username || '—'}</dd>
                <dt>Assigned worker</dt><dd>{complaint.assignedWorker ? `${complaint.assignedWorker.username} (${(complaint.assignedWorker.workerStatus || '').replaceAll('_', ' ')})` : '—'}</dd>
                <dt>Worker payout</dt><dd>{complaint.amount > 0 ? `₹${complaint.amount}` : '—'}</dd>
                {complaint.rated && <><dt>Citizen rating</dt><dd><Rating value={complaint.rating} readOnly size={16} />{complaint.feedback && <div className="small muted" style={{ fontWeight: 450 }}>“{complaint.feedback}”</div>}</dd></>}
              </dl>
            </div>
          </Card>
          {complaint.repairVerification && <RepairCheck check={complaint.repairVerification} />}
          <AiAssessmentPanel complaint={complaint} incidentPath={incident ? `/${mode}/incidents/${incident._id}` : undefined} />
        </div>

        <div className="stack-lg">
          <Card>
            <CardHeader title="Decision & actions" icon={UserCog} />
            <div className="card-body stack-sm">
              {actions.length === 0 ? <p className="muted small">No officer action is available while the complaint is “{statusLabel(complaint.status)}”.{complaint.status === 'Submitted' || complaint.status === 'AI_Processing' ? ' It will move to review automatically once AI analysis finishes.' : ''}</p> : actions.map((a, i) => {
                const meta = {
                  approve: { label: 'Approve complaint', icon: Check, variant: 'teal' },
                  reject: { label: 'Reject', icon: X, variant: 'danger' },
                  assign: { label: 'Assign worker', icon: HardHat, variant: 'primary' },
                  status: { label: a.label, icon: a.status === 'Resolved' ? CheckCheck : RotateCcw, variant: a.primary ? 'teal' : 'secondary' },
                }[a.type]
                return <Button key={i} block variant={a.type === 'status' && !a.primary ? 'secondary' : meta.variant} icon={meta.icon} onClick={() => open(a)}>{a.label || meta.label}</Button>
              })}
              <p className="tiny muted" style={{ marginTop: 6 }}>
                {ai?.autoApproval?.executed || ai?.requiresHumanReview === false
                  ? 'Normal complaints are auto-approved and assigned a worker by the AI agent. Every action is audit-logged.'
                  : 'Critical or sensitive complaints require officer approval before work begins — every action is audit-logged.'}
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader title="Recurring hotspot" icon={AlertTriangle} />
            <div className="card-body stack-sm">
              <Button block variant="secondary" icon={AlertTriangle} loading={hotspotBusy} onClick={handleCheckHotspot}>
                Check recurring hotspot
              </Button>

              {hotspot && !hotspot.isHotspot && (
                <p className="small muted">
                  Only <b>{hotspot.complaintCount}</b> matching complaint(s) found nearby (threshold: {hotspot.threshold || 3}).
                </p>
              )}

              {hotspot && hotspot.isHotspot && (
                <div className="stack-sm">
                  <Notice tone="danger" title={`Hotspot detected (${hotspot.complaintCount} complaints)`}>
                    {hotspot.analysis?.possible_root_cause || 'Underlying systemic defect detected.'}
                  </Notice>
                  {hotspot.analysis?.recommended_preventive_action && (
                    <Notice tone="warning" title="Recommended preventive action">
                      {hotspot.analysis.recommended_preventive_action}
                    </Notice>
                  )}
                  {hotspot.tickets?.length > 0 && (
                    <div className="tiny muted">
                      <div className="strong" style={{ marginBottom: 4 }}>Linked tickets</div>
                      <div className="row-sm" style={{ flexWrap: 'wrap' }}>
                        {hotspot.tickets.map((t) => <span key={t} className="code-pill">{t}</span>)}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Live policy & SLA" icon={RefreshCw} />
            <div className="card-body stack-sm">
              <div className="row between small">
                <span className="muted">Active version</span>
                <b style={{ color: 'var(--text)' }}>{complaint.policyVersion || 'v1'}</b>
              </div>
              <div className="row between small">
                <span className="muted">Recommended dept</span>
                <b style={{ color: 'var(--text)', textAlign: 'right' }}>{ai?.departmentRecommendation || '—'}</b>
              </div>
              {complaint.followUpQuestion && (
                <Notice tone="warning" title={`Follow-up question (${complaint.policyVersion || 'v1'})`}>
                  {complaint.followUpQuestion}
                </Notice>
              )}
              <Button block variant="secondary" icon={RefreshCw} loading={reevalBusy} onClick={handleReevaluate}>
                Re-evaluate with live policy
              </Button>
              {complaint.policyHistory?.length > 0 && (
                <div className="tiny muted" style={{ marginTop: 4 }}>
                  <div className="strong" style={{ marginBottom: 4 }}>Policy change log</div>
                  {complaint.policyHistory.map((h, i) => (
                    <div key={i} className="row between" style={{ marginTop: 2 }}>
                      <span>{h.previousVersion} → <b>{h.version}</b></span>
                      <span>{h.appliedAt ? formatDateTime(h.appliedAt) : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {incident && (
            <Card>
              <CardHeader title="Related incident" icon={Siren} />
              <div className="card-body"><div className="strong mono">{incident.incidentId}</div><div className="small muted">{incident.totalComplaints} related complaints · {incident.status}</div><Link to={`/${mode}/incidents/${incident._id}`} className="small strong">View incident →</Link></div>
            </Card>
          )}
          {isAdmin && (
            <Card>
              <CardHeader title="Audit trail" />
              <div className="card-body">{audit.error ? <ErrorState error={audit.error} onRetry={audit.refetch} /> : <Timeline entries={audit.data?.logs ? [...audit.data.logs].reverse() : []} role="admin" />}</div>
            </Card>
          )}
          <Card pad className="small muted">
            <div className="row between"><span>Deadline</span><b style={{ color: 'var(--text)' }}>{complaint.deadline ? formatDateTime(complaint.deadline) : 'Not set'}</b></div>
            <div className="row between" style={{ marginTop: 6 }}><span>Last updated</span><b style={{ color: 'var(--text)' }}>{formatDateTime(complaint.updatedAt)}</b></div>
            <div className="row-sm" style={{ marginTop: 6 }}><Star size={13} />Disputes used: <b style={{ color: 'var(--text)' }}>{complaint.disputeCount || 0}</b></div>
          </Card>
        </div>
      </div>

      <DepartmentTasks complaintId={complaint._id} />

      <Modal open={!!action} onClose={close} busy={busy} size={action?.type === 'assign' ? 'lg' : 'md'}
        title={{ approve: 'Approve complaint', reject: 'Reject complaint', assign: 'Assign a worker', status: action?.label }[action?.type] || ''}
        subtitle={complaint.ticketId}
        footer={<><Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button variant={action?.type === 'reject' ? 'danger' : 'primary'} loading={busy} disabled={!canSubmit} onClick={submit}>Confirm</Button></>}>
        <div className="stack">
          {err && <Notice tone="danger">{err.message}{err.errors?.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{err.errors.map((x, i) => <li key={i}>{x.field}: {x.message}</li>)}</ul>}</Notice>}
          {action?.type === 'reject' && <Textarea label="Reason (shown to the citizen)" required rows={4} maxLength={500} value={form.reason} onChange={set('reason')} counter={`${(form.reason || '').trim().length}/500 (min 5)`} />}
          {(action?.type === 'approve' || action?.type === 'assign') && (
            <>
              {action.type === 'assign' && (
                workers.loading && !workers.data ? <p className="muted">Loading available workers…</p>
                  : noWorkerEndpoint ? (
                    <Input label="Worker ID" required value={form.workerId} onChange={set('workerId')} hint="The backend does not expose a worker list for officers — paste the worker’s user ID (admins can copy it from Users)." />
                  ) : workers.error ? <ErrorState error={workers.error} onRetry={workers.refetch} /> : (
                    <Select label="Worker" required value={form.workerId} onChange={set('workerId')} hint="Only available workers from this complaint’s department can be assigned.">
                      <option value="">Select a worker…</option>
                      {(workerList || []).map((w) => <option key={w._id} value={w._id} disabled={w.workerStatus !== 'available'}>{w.username} — {(w.workerStatus || '').replaceAll('_', ' ')}</option>)}
                    </Select>
                  )
              )}
              <div className="form-grid">
                <Select label="Priority" value={form.priority} onChange={set('priority')}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</Select>
                <Input label="Worker payout (₹)" type="number" min="0" value={form.amount} onChange={set('amount')} hint="Credited to the worker when resolved." />
                <Input className="span-2" label="Deadline" type="datetime-local" value={form.deadline} onChange={set('deadline')} hint={action.type === 'approve' ? 'Leave empty to use the category SLA.' : 'Optional. Must be in the future.'} />
              </div>
            </>
          )}
          {(action?.type === 'approve' || action?.type === 'status') && <Textarea label={noteRequired ? 'Why are you accepting this? (required)' : 'Note (optional)'} required={noteRequired} rows={3} maxLength={500} value={form.note} onChange={set('note')} />}
        </div>
      </Modal>
    </div>
  )
}