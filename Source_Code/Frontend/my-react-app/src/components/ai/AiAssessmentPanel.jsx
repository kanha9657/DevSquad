import { Link } from 'react-router-dom'
import { AlertTriangle, BrainCircuit, CheckCircle2, Copy, Fingerprint, Landmark, Layers, ListChecks, ShieldAlert, Sparkles, Tag, UserCheck } from 'lucide-react'
import { Badge, PriorityBadge } from '../ui/Badge'
import ProgressBar from '../ui/ProgressBar'
import ConfidenceMeter from './ConfidenceMeter'
import SlaTracker from './SlaTracker'
import SimilarCases from './SimilarCases'
import { AI_MIN_CONFIDENCE, DUPLICATE_THRESHOLD } from '../../utils/constants'
import { formatDateTime } from '../../utils/format'

const RISK_TONE = { Low: 'success', Medium: 'warning', High: 'danger' }

function Tile({ icon: Icon, label, children }) {
  return (
    <div className="ai-tile">
      <div className="k"><Icon size={13} />{label}</div>
      <div className="v">{children}</div>
    </div>
  )
}

/**
 * Renders ONLY what the backend stored in `complaint.aiAssessment`. Nothing is estimated
 * or invented here: missing fields are shown as "not reported".
 */
export default function AiAssessmentPanel({ complaint, incidentPath }) {
  const ai = complaint?.aiAssessment
  const header = (right) => (
    <div className="ai-head">
      <div className="ai-title"><span className="ic"><BrainCircuit size={18} /></span>AI assessment</div>
      {right}
    </div>
  )

  if (!ai || !ai.status) {
    const busy = ['Submitted', 'AI_Processing'].includes(complaint?.status)
    return (
      <div className="ai-card">
        {header(<Badge tone="violet" dot={false}>{busy ? 'Analysing…' : 'Not available'}</Badge>)}
        <div className="ai-body">
          <div className="notice violet"><Sparkles size={18} /><div>{busy ? 'The AI agents are still analysing this complaint. Results appear here automatically once stored.' : 'No AI assessment is stored for this complaint.'}</div></div>
        </div>
      </div>
    )
  }

  if (ai.status === 'failed') {
    return (
      <div className="ai-card">
        {header(<Badge tone="danger" dot={false}>Analysis failed</Badge>)}
        <div className="ai-body">
          <div className="review-flag failed"><ShieldAlert size={20} /><div>AI analysis was unavailable for this complaint. It has been routed for manual review. {ai.summary}</div></div>
        </div>
      </div>
    )
  }

  const lowConf = typeof ai.confidence === 'number' && ai.confidence < AI_MIN_CONFIDENCE
  const reasons = [
    lowConf && `confidence below ${AI_MIN_CONFIDENCE * 100}%`,
    ai.isSensitive && 'sensitive category',
    ai.identityHiding && 'citizen identity protected',
  ].filter(Boolean)
  const selected = complaint.categoryId?.name
  const mismatch = selected && ai.category && selected.trim().toLowerCase() !== ai.category.trim().toLowerCase()
  const dup = ai.duplicateProbability ?? 0
  const incident = complaint.incidentId && typeof complaint.incidentId === 'object' ? complaint.incidentId : null

  return (
    <div className="ai-card">
      {header(<span className="tiny muted">{ai.model ? `${ai.model} · ` : ''}{formatDateTime(ai.processedAt)}</span>)}
      <div className="ai-body">
        {ai.summary && <div className="ai-summary"><div className="tiny strong muted" style={{ marginBottom: 4, letterSpacing: '.05em' }}>AI SUMMARY</div>{ai.summary}</div>}

        <div className={`review-flag ${ai.requiresHumanReview ? 'needed' : 'clear'}`}>
          {ai.requiresHumanReview ? <UserCheck size={20} /> : <CheckCircle2 size={20} />}
          <div>
            {ai.requiresHumanReview ? 'Human review required' : 'No special review flag'}
            <div className="small" style={{ fontWeight: 500, opacity: 0.9 }}>
              {ai.requiresHumanReview
                ? (reasons.length ? `Triggered by: ${reasons.join(', ')}.` : 'Flagged by the AI service or category policy.')
                : 'AI output is advisory — an officer still approves every complaint.'}
            </div>
          </div>
        </div>

        <div className="ai-grid">
          <Tile icon={Tag} label="Predicted category">
            {ai.category || <span className="muted">Not reported</span>}
            {mismatch && <div className="tiny" style={{ color: 'var(--warning)', fontWeight: 600, marginTop: 4 }}>Citizen chose “{selected}”</div>}
          </Tile>
          <Tile icon={Layers} label="AI priority">
            <div className="row-sm">{ai.priority ? <PriorityBadge priority={ai.priority} /> : <span className="muted">Not reported</span>}</div>
            {complaint.priority && ai.priority && complaint.priority !== ai.priority && <div className="tiny muted" style={{ marginTop: 4 }}>Current priority: {complaint.priority}</div>}
          </Tile>
          <Tile icon={Landmark} label="Recommended dept.">{ai.departmentRecommendation || <span className="muted">Not reported</span>}</Tile>
        </div>

        <div className="ai-tile">
          <div className="k" style={{ marginBottom: 10 }}><Fingerprint size={13} />Model confidence</div>
          <ConfidenceMeter value={ai.confidence} />
        </div>

        <div className="ai-tile">
          <div className="k" style={{ marginBottom: 10 }}><Copy size={13} />Duplicate detection</div>
          <div className="row between small" style={{ marginBottom: 6 }}>
            <span className="muted">Highest similarity to an existing complaint</span>
            <b>{Math.round(dup * 100)}%</b>
          </div>
          <ProgressBar value={dup} tone={dup >= DUPLICATE_THRESHOLD ? 'warning' : ''} label="Duplicate similarity" />
          {incident ? (
            <div className="notice violet" style={{ marginTop: 12 }}>
              <Layers size={18} />
              <div>
                Grouped into incident <b className="mono">{incident.incidentId}</b> with {incident.totalComplaints} related complaint{incident.totalComplaints === 1 ? '' : 's'}.
                The complaint remains an independent ticket.
                {incidentPath && <> <Link to={incidentPath} className="strong">View incident →</Link></>}
              </div>
            </div>
          ) : (
            <p className="tiny muted" style={{ marginTop: 8 }}>
              {dup >= DUPLICATE_THRESHOLD ? 'Similar complaints were found.' : `No similar complaints reached the ${DUPLICATE_THRESHOLD * 100}% grouping threshold.`}
            </p>
          )}
        </div>

        <div className="ai-tile">
          <div className="k" style={{ marginBottom: 10 }}><AlertTriangle size={13} />SLA &amp; risk</div>
          <div className="row-sm" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
            <span className="small muted">Risk level</span>
            {ai.slaEstimate?.risk ? <Badge tone={RISK_TONE[ai.slaEstimate.risk]}>{ai.slaEstimate.risk}</Badge> : <span className="muted small">Not reported</span>}
          </div>
          <SlaTracker estimate={ai.slaEstimate} complaint={complaint} />
        </div>

        <SimilarCases status={ai.historyStatus} cases={ai.similarCases} />

        {ai.evidence?.length > 0 && (
          <div>
            <div className="tiny strong muted" style={{ letterSpacing: '.05em', marginBottom: 8 }}><ListChecks size={13} style={{ verticalAlign: -2 }} /> EVIDENCE &amp; REASONING</div>
            <ul className="evidence">{ai.evidence.map((e, i) => <li key={i}><Sparkles size={15} /><span>{e}</span></li>)}</ul>
          </div>
        )}
      </div>
    </div>
  )
}
