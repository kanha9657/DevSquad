import { Check, X } from 'lucide-react'
import { PIPELINE, pipelineIndex } from '../../utils/status'

/** Progress stepper derived from the complaint's real status. */
export default function Pipeline({ status }) {
  const current = pipelineIndex(status)
  const stopped = status === 'Rejected'
  return (
    <div className="pipeline" role="list" aria-label="Grievance progress">
      {PIPELINE.map((step, i) => {
        const isDone = i < current || (status === 'Resolved' && i === current) || (status === 'Disputed' && i <= current)
        const isCurrent = i === current && !isDone
        const isStopped = stopped && i === current
        const cls = isStopped ? 'stopped' : isDone ? 'done' : isCurrent ? 'current' : ''
        return (
          <div key={step.key} className={`pipe-step ${cls}`} role="listitem" aria-current={isCurrent ? 'step' : undefined}>
            <div className="pipe-dot">{isStopped ? <X size={15} /> : isDone ? <Check size={15} /> : i + 1}</div>
            <div className="pipe-label">{isStopped ? 'Rejected' : step.label}</div>
          </div>
        )
      })}
    </div>
  )
}
