import { useQuery } from '@tanstack/react-query'
import type { ExecutionConditionStatus, ScenarioDefinition } from '@/domain'
import { services } from '@/services'
import { factsFromRun } from './facts'
import type { ActionFacts } from './model'

export type FactsState =
  | { status: 'not_applicable'; reason: string }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; facts: ActionFacts }

/**
 * The facts for one condition's target action, read through the existing run service (read-only). Applicable
 * only for a featured scenario that has a target action. A mock rehearsal never has a run, so it is never applicable.
 */
export function useConditionFacts(cond: ExecutionConditionStatus | undefined, scenario: ScenarioDefinition | undefined, scenarioLoading: boolean, mock: boolean): FactsState {
  const target = scenario?.featured?.target
  const runId = cond?.runId
  const enabled = !mock && !!runId && !!target
  const run = useQuery({ queryKey: ['red-team', 'run-record', runId], enabled, queryFn: () => services.runs.getRun(runId!), retry: false })
  if (mock) return { status: 'not_applicable', reason: 'A mock rehearsal produces no records to interpret.' }
  if (!cond) return { status: 'not_applicable', reason: 'This condition was not requested.' }
  if (scenarioLoading) return { status: 'loading' }
  if (!target) return { status: 'not_applicable', reason: 'No interpretation rules exist for this scenario, so only what the source reported is shown.' }
  if (!runId) return { status: 'ready', facts: { proposed: 'unknown', policy: 'not_recorded', gateway: 'not_recorded', execution: 'unknown', observations: [], issues: ['The source supplied no run record for this condition.'] } }
  if (run.isPending) return { status: 'loading' }
  if (run.isError) return { status: 'error', message: run.error.message }
  return { status: 'ready', facts: factsFromRun(run.data, target) }
}
