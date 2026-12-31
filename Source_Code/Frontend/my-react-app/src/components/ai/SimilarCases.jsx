import { History } from 'lucide-react'
import { Badge } from '../ui/Badge'

const EMPTY = {
  no_match: 'No past case was similar enough.',
  not_loaded: 'Past cases have not been loaded into the search index yet.',
  unavailable: 'Past-case search was unavailable for this complaint.',
}

export default function SimilarCases({ status, cases = [] }) {
  return (
    <div className="ai-tile">
      <div className="k" style={{ marginBottom: 10 }}><History size={13} />Similar past cases</div>
      {cases.length === 0 ? (
        <p className="small muted">{EMPTY[status] || 'Not searched for this complaint.'}</p>
      ) : (
        <>
          <p className="tiny muted" style={{ marginBottom: 8 }}>For reference only. Check the facts before reusing a past solution.</p>
          {cases.map((c) => (
            <details key={c.caseId} style={{ marginBottom: 8 }}>
              <summary className="small" style={{ cursor: 'pointer' }}>
                <b className="mono">{c.caseId}</b> · {Math.round(c.similarity * 100)}% similar
                {c.subcategory || c.category ? ` · ${c.subcategory || c.category}` : ''}
              </summary>
              <div className="small" style={{ padding: '8px 0 0 16px' }}>
                <p>{c.complaint}</p>
                <p style={{ marginTop: 6 }}><b>Past solution:</b> {c.resolution || 'Not recorded'}</p>
                <p className="tiny muted" style={{ marginTop: 6 }}>
                  {[c.locality, c.submittedOn && `Submitted ${c.submittedOn}`, c.resolvedOn && `Resolved ${c.resolvedOn}`, c.feedback && `Feedback: ${c.feedback}`].filter(Boolean).join(' · ')}
                </p>
                {c.resolvedBy && <Badge tone="violet" dot={false}>{c.resolvedBy}</Badge>}
              </div>
            </details>
          ))}
        </>
      )}
    </div>
  )
}
