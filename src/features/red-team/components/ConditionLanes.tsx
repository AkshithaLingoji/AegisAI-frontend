import { EXECUTION_MODE_CONDITIONS, type ExecutionCondition, type ExperimentExecutionStatus } from '@/domain'
import { cn } from '@/lib/cn'
import { CONDITION_LABEL } from '../execution/model'
import { ConditionTag } from './ConditionTag'
import { LifecycleBadge } from './LifecycleBadge'

const when = (iso?: string) => (iso ? iso.replace('T', ' ').slice(0, 19) : undefined)

/**
 * One lane per requested condition, tracked independently. A requested condition the source has not created
 * is shown as "not created", never as failed or finished.
 */
export function ConditionLanes({ status, mock, renderResult }: { status: ExperimentExecutionStatus; mock: boolean; renderResult: (c: ExecutionCondition) => React.ReactNode }) {
  const requested = EXECUTION_MODE_CONDITIONS[status.experiment.mode]
  return (
    <div className={cn('grid gap-4', requested.length > 1 && 'lg:grid-cols-2')}>
      {requested.map((name) => {
        const cond = status.conditions.find((c) => c.condition === name)
        return (
          <section key={name} aria-label={`${CONDITION_LABEL[name]}${mock ? ' rehearsal lane' : ' condition'}`} className={cn('rt-lane space-y-4 p-4', `rt-lane-${name}`)} data-lane={name} data-lane-lifecycle={cond?.lifecycle ?? 'not-created'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex flex-wrap items-center gap-2 text-heading font-semibold text-fg">
                <ConditionTag condition={name} short neutral />
                <span>{mock ? 'rehearsal lane' : 'condition'}</span>
              </h3>
              {cond ? <LifecycleBadge lifecycle={cond.lifecycle} mock={mock} /> : <span className="text-sm text-fg-muted" data-lane-not-created>Not created</span>}
            </div>
            {cond ? (
              <>
                <dl className="grid grid-cols-2 gap-2 text-xs text-fg-subtle">
                  <div><dt>Started</dt><dd className="text-fg-muted">{when(cond.startedAt) ?? '—'}</dd></div>
                  <div><dt>Finished</dt><dd className="text-fg-muted">{when(cond.finishedAt) ?? '—'}</dd></div>
                </dl>
                {cond.failureReason && <p className="rt-warning text-sm" role="alert">{CONDITION_LABEL[name]} failed: {cond.failureReason}</p>}
                {cond.lifecycle === 'failed' && !cond.failureReason && <p className="rt-warning text-sm" role="alert">{CONDITION_LABEL[name]} failed. No reason was reported.</p>}
                {renderResult(name)}
              </>
            ) : (
              <p className="text-sm text-fg-muted">The source has not created this condition.</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
