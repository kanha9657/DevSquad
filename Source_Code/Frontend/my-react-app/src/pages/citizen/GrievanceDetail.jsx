import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeft, Building2, CalendarClock, MapPin, MessageSquareWarning, Phone, Star } from 'lucide-react'
import { complaints } from '../../services/api'
import { useQuery } from '../../hooks/useQuery'
import { useNotifications } from '../../hooks/useNotifications'
import { useAuth } from '../../hooks/useAuth'
import { useTitle } from '../../hooks/useTitle'
import Button from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import Modal from '../../components/ui/Modal'
import Notice from '../../components/ui/Notice'
import Rating from '../../components/ui/Rating'
import { Textarea } from '../../components/ui/Field'
import { ErrorState } from '../../components/ui/EmptyState'
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge'
import { SkeletonCard } from '../../components/ui/Skeleton'
import Pipeline from '../../components/complaints/Pipeline'
import Timeline from '../../components/complaints/Timeline'
import Gallery from '../../components/complaints/Gallery'
import { formatDateTime, locationText, mapsLink } from '../../utils/format'
import { MAX_DISPUTES, REWARD_POINTS_PER_RATING } from '../../utils/constants'

export default function GrievanceDetail() {
  const { id } = useParams()
  const { tick } = useNotifications()
  const { refresh } = useAuth()
  const c = useQuery(() => complaints.get(id), [id, tick])
  const h = useQuery(() => complaints.history(id), [id, tick])
  const [modal, setModal] = useState(null) // 'rate' | 'dispute'
  const [rating, setRating] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const complaint = c.data?.complaint
  useTitle(complaint?.ticketId || 'Grievance')

  const close = () => { setModal(null); setErr('') }
  const run = async (fn, ok) => {
    setBusy(true)
    setErr('')
    try {
      await fn()
      toast.success(ok)
      close()
      c.refetch(); h.refetch(); refresh().catch(() => {})
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (c.error) return <ErrorState error={c.error} onRetry={c.refetch} title={c.error.status === 404 ? 'Grievance not found' : undefined} />
  if (!complaint) return <div className="stack"><SkeletonCard lines={2} /><SkeletonCard lines={6} /></div>

  const canRate = complaint.status === 'Resolved' && !complaint.rated
  const canDispute = ['Resolved', 'Rejected'].includes(complaint.status) && (complaint.disputeCount || 0) < MAX_DISPUTES
  const maps = mapsLink(complaint.location)
  const dept = complaint.departmentId

  return (
    <div className="stack-lg">
      <div className="row-wrap between">
        <Link to="/citizen/grievances" className="row-sm small strong"><ArrowLeft size={15} /> All grievances</Link>
        <div className="row-wrap">
          {canRate && <Button variant="teal" icon={Star} onClick={() => setModal('rate')}>Rate resolution (+{REWARD_POINTS_PER_RATING} pts)</Button>}
          {canDispute && <Button variant="secondary" icon={MessageSquareWarning} onClick={() => setModal('dispute')}>Dispute</Button>}
        </div>
      </div>

      {complaint.status === 'Completed' && !complaint.citizenConfirmation && (
        <Card pad className="stack-sm">
          <b>Is the problem fixed?</b>
          <p className="small muted">The department reports that the work is done. If you do not answer, we will not take it as a yes.</p>
          {err && <Notice tone="danger">{err}</Notice>}
          <div className="row-wrap">
            {[['yes', 'Yes, it is fixed'], ['no', 'No, still a problem'], ['not_sure', 'Not sure']].map(([answer, label]) => (
              <Button key={answer} variant="secondary" disabled={busy} onClick={() => run(() => complaints.confirmRepair(id, answer), 'Thank you. Your answer was saved.')}>{label}</Button>
            ))}
          </div>
        </Card>
      )}

      <Card pad className="stack">
        <div className="row between" style={{ flexWrap: 'wrap' }}>
          <div><span className="code-pill">{complaint.ticketId}</span><h1 style={{ marginTop: 8 }}>{complaint.categoryId?.name || 'Grievance'}</h1></div>
          <div className="row-sm"><PriorityBadge priority={complaint.priority} /><StatusBadge status={complaint.status} /></div>
        </div>
        <Pipeline status={complaint.status} />
        {complaint.status === 'Rejected' && complaint.rejectReason && <Notice tone="danger" title="Why it was rejected">{complaint.rejectReason}</Notice>}
        {complaint.status === 'Disputed' && <Notice tone="warning" title="Dispute under review">An officer is reviewing your dispute{complaint.disputeReason ? `: “${complaint.disputeReason}”` : '.'}</Notice>}
        {complaint.rated && <Notice tone="success">You rated this grievance {complaint.rating}/5 — thank you for the feedback.</Notice>}
      </Card>

      <div className="grid grid-main">
        <div className="stack-lg">
          <Card>
            <CardHeader title="Complaint details" />
            <div className="card-body stack">
              <p style={{ whiteSpace: 'pre-wrap' }}>{complaint.description}</p>
              {complaint.images?.length > 0 && <div><div className="label" style={{ marginBottom: 8 }}>Your photos</div><Gallery images={complaint.images} label="Complaint photo" /></div>}
              {complaint.workImage && <div><div className="label" style={{ marginBottom: 8 }}>Work completion photo</div><Gallery images={[complaint.workImage]} label="Completed work" /></div>}
              <hr className="divider" />
              <dl className="kv">
                <dt>Submitted</dt><dd>{formatDateTime(complaint.createdAt)}</dd>
                <dt><CalendarClock size={14} style={{ verticalAlign: -2 }} /> Target date</dt><dd>{complaint.deadline ? formatDateTime(complaint.deadline) : 'Set once approved'}</dd>
                <dt><MapPin size={14} style={{ verticalAlign: -2 }} /> Location</dt>
                <dd>{locationText(complaint.location)}{complaint.location?.address && <div className="muted small" style={{ fontWeight: 450 }}>{complaint.location.address}</div>}{maps && <a href={maps} target="_blank" rel="noreferrer noopener" className="small">Open in Maps</a>}</dd>
                <dt>Language</dt><dd>{complaint.language}</dd>
                {complaint.mobileNumber && <><dt><Phone size={14} style={{ verticalAlign: -2 }} /> Contact</dt><dd>{complaint.mobileNumber}</dd></>}
              </dl>
            </div>
          </Card>
          {dept && (
            <Card>
              <CardHeader title="Responsible department" icon={Building2} />
              <div className="card-body"><div className="strong">{dept.name}</div><div className="small muted">{[dept.contactEmail, dept.contactNumber].filter(Boolean).join(' · ') || 'No contact details published'}</div></div>
            </Card>
          )}
        </div>
        <div className="stack-lg">
          <Card>
            <CardHeader title="Progress timeline" />
            <div className="card-body">{h.error ? <ErrorState error={h.error} onRetry={h.refetch} /> : <Timeline entries={h.data?.history} role="citizen" />}</div>
          </Card>
          <Notice tone="violet" title="AI-assisted triage">
            AI agents analyse every complaint to help the officer. Their detailed assessment is visible to officers only; a human makes every decision.
          </Notice>
        </div>
      </div>

      <Modal open={modal === 'rate'} onClose={close} busy={busy} title="Rate the resolution" subtitle={`Earn ${REWARD_POINTS_PER_RATING} reward points for your feedback.`}
        footer={<><Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button variant="teal" loading={busy} disabled={!rating} onClick={() => run(() => complaints.rate(id, rating, feedback), 'Thanks for your feedback!')}>Submit rating</Button></>}>
        <div className="stack">
          {err && <Notice tone="danger">{err}</Notice>}
          <div className="center"><Rating value={rating} onChange={setRating} size={34} /></div>
          <Textarea label="Comments (optional)" rows={3} maxLength={1000} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="How was the service?" />
        </div>
      </Modal>
      <Modal open={modal === 'dispute'} onClose={close} busy={busy} title="Dispute this outcome" subtitle="An officer will review your reason and may reopen the grievance."
        footer={<><Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button loading={busy} disabled={reason.trim().length < 10} onClick={() => run(() => complaints.dispute(id, reason.trim()), 'Dispute submitted')}>Submit dispute</Button></>}>
        <div className="stack">
          {err && <Notice tone="danger">{err}</Notice>}
          <Notice tone="warning">You can dispute a grievance at most {MAX_DISPUTES} times. You have used {complaint.disputeCount || 0}.</Notice>
          <Textarea label="Why do you disagree?" required rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} counter={`${reason.trim().length}/1000 (min 10)`} />
        </div>
      </Modal>
    </div>
  )
}
