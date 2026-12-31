import { useState } from 'react'
import { motion } from 'framer-motion'
import toast from 'react-hot-toast'
import { CalendarClock, ChevronDown, ExternalLink, IndianRupee, MapPin, Phone, Play, CheckCheck } from 'lucide-react'
import { worker } from '../../services/api'
import Button from '../ui/Button'
import { PriorityBadge, StatusBadge } from '../ui/Badge'
import Gallery from '../complaints/Gallery'
import { DeadlineCell } from '../complaints/Cells'
import { formatDateTime, formatINR, locationText, mapsLink } from '../../utils/format'

export default function TaskCard({ task, onChanged, onComplete, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const [busy, setBusy] = useState(false)
  const maps = mapsLink(task.location)

  const start = async () => {
    setBusy(true)
    try { await worker.start(task._id); toast.success('Work started'); onChanged?.() } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  return (
    <motion.div layout className="card task-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} id={`task-${task._id}`}
      style={defaultOpen ? { borderColor: 'var(--blue)', boxShadow: '0 0 0 3px rgba(37,99,235,.12)' } : undefined}>
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <div className="row-sm"><span className="code-pill">{task.ticketId}</span><PriorityBadge priority={task.priority} /></div>
        <StatusBadge status={task.status} />
      </div>
      <p className={open ? '' : 'clamp-2'} style={{ whiteSpace: open ? 'pre-wrap' : undefined }}>{task.description}</p>
      <div className="task-meta">
        <span><MapPin size={14} />{locationText(task.location)}</span>
        {task.deadline && <span><CalendarClock size={14} />Due {formatDateTime(task.deadline)}</span>}
        {task.amount > 0 && <span><IndianRupee size={14} />{formatINR(task.amount)} payout</span>}
        {['Assigned', 'In_Progress'].includes(task.status) && <span><DeadlineCell complaint={task} /></span>}
      </div>
      {open && (
        <div className="stack-sm">
          {task.location?.address && <div className="small muted">Address: {task.location.address}</div>}
          {task.mobileNumber && <div className="small row-sm"><Phone size={14} className="muted" /><a href={`tel:${task.mobileNumber}`}>{task.mobileNumber}</a></div>}
          {task.aiAssessment?.identityHiding && <div className="small muted">Citizen contact details are protected for this complaint.</div>}
          {task.images?.length > 0 && <Gallery images={task.images} label="Issue photo" />}
          {task.workImage && <><div className="label">Your completion photo</div><Gallery images={[task.workImage]} label="Completion photo" /></>}
        </div>
      )}
      <div className="row-wrap between">
        <div className="row-sm">
          {task.status === 'Assigned' && <Button icon={Play} loading={busy} onClick={start}>Start work</Button>}
          {task.status === 'In_Progress' && <Button variant="teal" icon={CheckCheck} onClick={() => onComplete(task)}>Mark completed</Button>}
          {maps && <a href={maps} target="_blank" rel="noreferrer noopener"><Button variant="secondary" icon={ExternalLink}>Directions</Button></a>}
        </div>
        <Button variant="ghost" size="sm" iconRight={ChevronDown} onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? 'Less' : 'Details'}</Button>
      </div>
    </motion.div>
  )
}
