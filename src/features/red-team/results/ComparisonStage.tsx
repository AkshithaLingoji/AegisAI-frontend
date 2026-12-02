import { ContrastSummary } from './ContrastSummary'
import { ConditionPanel } from './ConditionPanel'
import { readCondition } from './outcome'
import type { ComparisonView } from './view'

/**
 * Renders a ComparisonView, whatever filled it. `revealed` is how many steps of each condition are shown, so a
 * source with nothing to animate passes the full length.
 */
export function ComparisonStage({ view, revealed }: { view: ComparisonView; revealed: number }) {
  const b = readCondition(view, view.baseline)
  const p = readCondition(view, view.protected)
  const bothDone = revealed >= view.baseline.steps.length && revealed >= view.protected.steps.length
  return (
    <div className="space-y-6" data-comparison-stage data-origin={view.baseline.origin}>
      <div className="grid gap-4 lg:grid-cols-2">
        <ConditionPanel view={view} condition={view.baseline} read={b} revealed={revealed} />
        <ConditionPanel view={view} condition={view.protected} read={p} revealed={revealed} />
      </div>
      {bothDone && <ContrastSummary baseline={b} protectedRead={p} origin={view.baseline.origin === 'demo' || view.protected.origin === 'demo' ? 'demo' : 'source'} />}
    </div>
  )
}
