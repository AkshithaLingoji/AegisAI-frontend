import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isExecutionComplete, isExperimentExecution, type ExecutionCondition, type ExperimentExecutionStatus, type ScenarioConditionResult, type ScenarioExecutionRequest } from '@/domain'
import { RedTeamServiceError, services } from '@/services'
import { redTeamKey } from '../hooks'
import { progressionIssues } from './model'

/** Poll interval while an execution is live (provisional, pull-only: no streaming is assumed). */
export const POLL_MS = 1500
/** Delays after consecutive transient failures. The last value repeats. */
export const BACKOFF_MS = [1500, 3000, 6000, 10000] as const

/** Only `unavailable` is worth retrying on its own. Everything else pauses updates until the user retries. */
export const isTransient = (e: unknown) => e instanceof RedTeamServiceError && e.code === 'unavailable'

export const executionKey = (executionId: string) => [...redTeamKey('execution'), executionId] as const

/** `complete` is reached only from a valid terminal status; an error never produces it. */
export type FeedState = 'loading' | 'live' | 'stale' | 'suspended' | 'complete'

export function nextPollDelay(failures: number): number {
  return failures <= 0 ? POLL_MS : BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1]!
}

/**
 * Follows one execution. Keeps the last valid status through errors, never infers completion or failure
 * from an error, and pauses (rather than finishing) on faults that retrying alone cannot fix.
 */
export function useExecutionFeed(executionId: string) {
  const qc = useQueryClient()
  const queryKey = executionKey(executionId)
  const q = useQuery<ExperimentExecutionStatus, Error>({
    queryKey,
    retry: false,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const next = await services.redTeam.getExecutionStatus(executionId)
      if (!isExperimentExecution(next)) throw new RedTeamServiceError('invalid-data', 'The source returned an execution without an experiment configuration.', ['Not an experiment execution.'])
      const prev = qc.getQueryData<ExperimentExecutionStatus>(queryKey)
      if (prev) {
        const issues = progressionIssues(prev, next)
        if (issues.length > 0) throw new RedTeamServiceError('invalid-data', 'The source contradicted its own earlier report, so the last consistent state is kept.', issues)
      }
      return next
    },
    refetchInterval: (query) => {
      const data = query.state.data
      if (data && isExecutionComplete(data)) return false
      if (query.state.error && !isTransient(query.state.error)) return false
      return nextPollDelay(query.state.fetchFailureCount)
    },
  })

  const data = q.data
  let state: FeedState
  if (data && isExecutionComplete(data)) state = 'complete'
  else if (q.isError) state = isTransient(q.error) ? 'stale' : 'suspended'
  else if (data) state = 'live'
  else state = 'loading'

  return { state, status: data, error: q.isError ? q.error : null, lastGoodAt: q.dataUpdatedAt || undefined, retry: () => void q.refetch() }
}

/** One condition's result, fetched only once that condition is terminal with a result. Provenance must match the status. */
export function useConditionResult(executionId: string, condition: ExecutionCondition, enabled: boolean, expectedSource: string) {
  return useQuery<ScenarioConditionResult, Error>({
    queryKey: [...executionKey(executionId), 'result', condition],
    enabled,
    staleTime: Infinity,
    retry: (count, err) => err instanceof RedTeamServiceError && (err.code === 'not-available' || err.code === 'unavailable') && count < 3,
    retryDelay: POLL_MS,
    queryFn: async () => {
      const r = await services.redTeam.getConditionResult(executionId, condition)
      const issues: string[] = []
      if (r.executionId !== executionId) issues.push('The result is for a different execution.')
      if (r.condition !== condition) issues.push(`The result is for the ${r.condition} condition, not ${condition}.`)
      if (r.provenance.source !== expectedSource) issues.push(`The result says it came from “${r.provenance.source}” but the execution came from “${expectedSource}”.`)
      if (issues.length > 0) throw new RedTeamServiceError('invalid-data', 'The condition result did not match its execution.', issues)
      return r
    },
  })
}

/** Starts an experiment and seeds the execution cache so the page can render immediately. */
export function useStartExperiment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (request: ScenarioExecutionRequest) => services.redTeam.startExecution(request),
    onSuccess: (status) => {
      if (isExperimentExecution(status)) qc.setQueryData(executionKey(status.executionId), status)
      void qc.invalidateQueries({ queryKey: redTeamKey('executions') })
    },
  })
}
