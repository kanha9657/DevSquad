import { Bot, Link2, MessageSquareHeart, PlusCircle, ScrollText } from 'lucide-react'
import { STATUS_META, statusLabel } from '../../utils/status'
import { formatDateTime } from '../../utils/format'

const TONE_CLASS = { success: 'success', danger: 'danger', warning: 'warning', violet: 'violet', neutral: 'neutral', info: '', teal: 'success' }

const describe = (e, role) => {
  let text = e.description || ''
  // Citizens must not learn worker identities (the API hides them elsewhere), so generalise the wording.
  if (role === 'citizen' && /^(Re)?[Aa]ssigned to/.test(text)) text = 'Assigned to a field worker.'
  if (role === 'citizen' && /^Worker started work/.test(text)) text = 'Work has started on site.'
  return text
}

function entryMeta(e) {
  switch (e.action) {
    case 'COMPLAINT_CREATED': return { title: 'Complaint submitted', icon: PlusCircle, tone: '' }
    case 'INCIDENT_LINKED': return { title: 'Grouped with similar reports', icon: Link2, tone: 'violet' }
    case 'RATED': return { title: 'Feedback received', icon: MessageSquareHeart, tone: 'success' }
    case 'STATUS_CHANGED': {
      const meta = STATUS_META[e.newStatus]
      return { title: statusLabel(e.newStatus), icon: meta?.icon || ScrollText, tone: TONE_CLASS[meta?.tone] ?? '' }
    }
    default: return { title: (e.action || 'Update').replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), icon: ScrollText, tone: 'neutral' }
  }
}

export default function Timeline({ entries, role }) {
  if (!entries?.length) return <p className="muted">No activity recorded yet.</p>
  return (
    <div className="timeline">
      {[...entries].reverse().map((e, i) => {
        const m = entryMeta(e)
        const Icon = m.icon
        const byAi = e.actorType === 'ai'
        return (
          <div className="tl-item" key={e._id || i}>
            <div className={`tl-dot ${m.tone}`}>{byAi ? <Bot size={15} /> : <Icon size={15} />}</div>
            <div className="tl-body">
              <div className="tl-title">{m.title}</div>
              <div className="tl-time">{formatDateTime(e.createdAt)}{e.actorType && e.actorType !== 'system' ? ` · ${e.actorType}` : ''}</div>
              {describe(e, role) && <div className="tl-desc">{describe(e, role)}</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
