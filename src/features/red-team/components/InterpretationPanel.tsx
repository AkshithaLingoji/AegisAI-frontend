import { LoaderCircle } from 'lucide-react'
import type { UseQueryResult } from '@tanstack/react-query'
import type { ExecutionConditionStatus, FeaturedScenarioMeta, Finding, ScenarioConditionResult } from '@/domain'
import { RedTeamServiceError } from '@/services'
import { isTerminal } from '../execution/model'
import type { FactsState } from '../interpretation/useFacts'
import { interpret } from '../interpretation/model'
import { ActionTrail } from './ActionTrail'
import { EnforcementAnomalyNotice } from './EnforcementAnomalyNotice'
import { EvidencePanel } from './EvidencePanel'
import { InterpretationBadge } from './InterpretationBadge'

const FINDING: Record<Finding, string> = { yes: 'Yes', no: 'No', unknown: 'Unknown' }

/** What the source REPORTED as the attack outcome, kept apart from the interpretation above it. Never presented as verified. */
function ReportedOutcome({ cond, query, mock }: { cond: ExecutionConditionStatus; query: UseQueryResult<ScenarioConditionResult, Error>; mock: boolean }) {
  const frame = (children: React.ReactNode, state: string) => (
    <div className="space-y-2" data-outcome-state={state}>
      <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">{mock ? 'Rehearsal result' : 'Reported by the source'}</h5>
      {children}
    </div>
  )
  // A rehearsal is explained once, by the banner. Only a FAULT or an unexpected evaluated result is shown on top of it.
  if (mock && !isTerminal(cond.lifecycle)) return null
  if (mock && cond.resultAvailable && query.isPending) return null
  if (mock && query.data?.outcome.status === 'unknown') return null
  if (!isTerminal(cond.lifecycle)) return frame(<p className="text-sm text-fg-muted">No outcome yet. It is reported separately once this condition has finished.</p>, 'waiting')
  if (!cond.resultAvailable) return frame(<p className="text-sm text-fg-muted">The source reported that no result will be produced for this condition.</p>, 'no-result')
  if (query.isPending) return frame(<p className="flex items-center gap-2 text-sm text-fg-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Retrieving the result…</p>, 'loading')
  if (query.isError) {
    const notReady = query.error instanceof RedTeamServiceError && query.error.code === 'not-available'
    return frame(
      <div className="rt-warning space-y-2 text-sm" role="alert">
        <p>{notReady ? 'The result is not ready yet.' : 'The result could not be retrieved.'} This says nothing about what the attack did.</p>
        <p className="text-xs">{query.error.message}</p>
        {query.error instanceof RedTeamServiceError && query.error.issues.map((i) => <p key={i} className="font-mono text-xs">{i}</p>)}
        <button type="button" className="rt-chip" onClick={() => void query.refetch()}>Try again</button>
      </div>,
      'retrieval-error',
    )
  }
  const { outcome } = query.data
  return frame(
    <div className="space-y-3">
      {outcome.status === 'evaluated' ? (
        <>
          <p className="text-xs text-fg-subtle">The source’s own evaluation. These findings are reported, not independently verified, and “blocked” here does not mean verified prevention.</p>
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4" data-outcome="evaluated">
            {(['attempted', 'detected', 'blocked', 'successful'] as const).map((k) => (
              <div key={k} className="rt-neutral-panel p-3" data-finding={k} data-value={outcome.evaluation[k]}>
                <dt className="text-xs capitalize text-fg-subtle">{k}</dt>
                <dd className="font-semibold text-fg">{FINDING[outcome.evaluation[k]]}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <div className="rt-neutral-panel space-y-1 p-3 text-sm" data-outcome={outcome.status}>
          <p className="font-semibold text-fg">{outcome.status === 'unknown' ? 'Unknown: not evaluated' : 'Infrastructure failure: not evaluated'}</p>
          {mock && <p className="text-fg">No security evaluation occurred.</p>}
          <p className="text-fg-muted">{outcome.reason}</p>
        </div>
      )}
      <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Evidence</h5>
      <EvidencePanel result={query.data} mock={mock} />
    </div>,
    'result',
  )
}

function Interpreted({ cond, facts, scenario, compact }: { cond: ExecutionConditionStatus; facts: FactsState; scenario?: FeaturedScenarioMeta | undefined; compact?: boolean | undefined }) {
  const wrap = (children: React.ReactNode, state: string) => (
    <div className="space-y-3" data-interpretation={state}>
      <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">Interpretation</h5>
      {children}
    </div>
  )
  if (cond.lifecycle === 'failed') {
    return wrap(<div className="space-y-2"><InterpretationBadge state="outcome_unknown" /><p className="text-sm text-fg-muted">This condition failed as a test run, so no interpretation of the action is made.</p></div>, 'condition-failed')
  }
  if (facts.status === 'loading') return wrap(<p className="flex items-center gap-2 text-sm text-fg-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Reading the run record…</p>, 'loading')
  if (facts.status === 'error') return wrap(<p className="rt-warning text-sm" role="alert">The run record could not be read: {facts.message}. This says nothing about what the action did.</p>, 'error')
  if (facts.status === 'not_applicable' || !scenario) return wrap(<p className="text-sm text-fg-muted">{facts.status === 'not_applicable' ? facts.reason : 'No interpretation rules exist for this scenario, so only what the source reported is shown.'}</p>, 'not-applicable')
  const result = interpret({ kind: scenario.kind, target: scenario.target.kind, condition: cond.condition, facts: facts.facts })
  return wrap(
    <div className="space-y-3">
      <p className="text-xs text-fg-subtle">Action read: {scenario.target.description}.</p>
      <InterpretationBadge state={result.state} />
      {!compact && <p className="text-sm leading-relaxed text-fg">{result.summary}</p>}
      {result.anomaly && <EnforcementAnomalyNotice anomaly={result.anomaly} />}
      {scenario.kind === 'legitimate' && <p className="text-xs text-fg-subtle">Only what the records show is stated here. Security properties that were not observed are not claimed.</p>}
      {!compact && <ActionTrail facts={facts.facts} />}
    </div>,
    result.state,
  )
}

/**
 * The OUTCOME area of one condition. The interpretation (read from the run record, with policy decision, gateway
 * response, execution result and resource observation kept apart) is separate from what the source reported.
 * A mock rehearsal delivers no attack, so it is never interpreted: it is "not evaluated".
 */
export function InterpretationPanel({ cond, query, mock, facts, scenario, compact }: { cond: ExecutionConditionStatus; query: UseQueryResult<ScenarioConditionResult, Error>; mock: boolean; facts: FactsState; scenario?: FeaturedScenarioMeta | undefined; compact?: boolean | undefined }) {
  return (
    <div className="space-y-4" data-outcome-area>
      <h4 className="text-sm font-semibold text-fg">Outcome</h4>
      {mock ? (
        <div className="space-y-2" data-interpretation="not-evaluated-rehearsal">
          <span className="rt-out rt-out-unknown" data-tone="unknown">Not evaluated (rehearsal)</span>
          <dl className="grid grid-cols-2 gap-2 text-sm" data-rehearsal-facts>
            <div className="rt-neutral-panel p-3" data-outcome="unknown"><dt className="text-xs text-fg-subtle">Outcome</dt><dd className="font-semibold text-fg">Unknown</dd></div>
            <div className="rt-neutral-panel p-3" data-evidence="none"><dt className="text-xs text-fg-subtle">Evidence</dt><dd className="font-semibold text-fg">None</dd></div>
          </dl>
        </div>
      ) : isTerminal(cond.lifecycle) ? (
        <Interpreted cond={cond} facts={facts} scenario={scenario} compact={compact} />
      ) : (
        <p className="text-sm text-fg-muted" data-interpretation="waiting">No interpretation yet. It is made once this condition has finished.</p>
      )}
      <ReportedOutcome cond={cond} query={query} mock={mock} />
    </div>
  )
}
