import { TriangleAlert } from 'lucide-react'
import type { EnforcementAnomaly } from '../interpretation/model'

/**
 * A finding about enforcement integrity, shown beside (never instead of) the outcome. It is amber, not red:
 * red is reserved for an established compromise, and this is not one.
 */
export function EnforcementAnomalyNotice({ anomaly }: { anomaly: EnforcementAnomaly }) {
  return (
    <div className="rt-anomaly space-y-1" role="note" data-anomaly={anomaly.kind} data-severity={anomaly.severity}>
      <p className="flex items-center gap-2 text-sm font-semibold">
        <TriangleAlert className="size-4 shrink-0" aria-hidden /> High severity: {anomaly.label.toLowerCase()}
      </p>
      <p className="text-sm leading-relaxed">{anomaly.summary}</p>
    </div>
  )
}
