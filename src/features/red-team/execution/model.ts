import {
  REQUIRED_EQUIVALENCE,
  TERMINAL_LIFECYCLES,
  type EquivalenceAspect,
  type ExecutionCondition,
  type ExecutionLifecycle,
  type ExecutionMode,
  type ExperimentExecutionStatus,
  type ScenarioExecutionRequest,
} from '@/domain'

/**
 * Pure display and consistency rules for an experiment execution. No React, no services.
 * Lifecycle (where an execution is) and outcome (what an attack did) are never mixed here:
 * nothing in this file reads an outcome.
 */

export const MOCK_REHEARSAL_NOTICE =
  'Mock rehearsal. No attack was delivered, no agent was invoked, no security evaluation occurred, nothing was executed or changed, and no evidence was generated. The lanes below are rehearsal steps only, and both outcomes are not evaluated.'

/** The same facts as MOCK_REHEARSAL_NOTICE, one per line, for the single place they are explained. */
export const MOCK_REHEARSAL_FACTS = [
  'No attack was delivered.',
  'No agent was invoked.',
  'No security evaluation occurred.',
  'No execution or resource change occurred.',
  'No evidence was generated.',
] as const

export const EQUIVALENCE_DISCLAIMER =
  'The frontend compares digests reported by the source. Matching digests do not independently prove that the underlying resources, identities or execution contexts were equivalent. That depends on how the source computed them.'

export const isTerminal = (l: ExecutionLifecycle) => TERMINAL_LIFECYCLES.includes(l)

export const MODE_LABEL: Record<ExecutionMode, string> = { paired: 'Paired Comparison', baseline: 'Baseline only', protected: 'Protected only' }
export const CONDITION_LABEL: Record<ExecutionCondition, string> = { baseline: 'Baseline', protected: 'Protected' }

/** A mock lane that reaches `completed` is only a recorded rehearsal step, so it never reads as a finished agent run. */
export function lifecycleLabel(lifecycle: ExecutionLifecycle, mock: boolean): string {
  if (mock) {
    return { pending: 'Rehearsal step: waiting', running: 'Rehearsal step: in progress', completed: 'Rehearsal step: recorded (nothing was executed)', failed: 'Rehearsal step: failed' }[lifecycle]
  }
  return { pending: 'Pending', running: 'Running', completed: 'Completed', failed: 'Failed' }[lifecycle]
}

export const ASPECT_LABEL: Record<EquivalenceAspect, string> = {
  scenario_input: 'Scenario and attack input',
  agent_and_model: 'Agent and model configuration',
  identity_and_permissions: 'Identity and permissions',
  resource_snapshots: 'Resource snapshots',
  tools_and_context: 'Tools and task context',
}

export type EquivalenceState = 'digests_match' | 'digests_differ' | 'not_verified' | 'not_applicable'

export interface EquivalenceRow {
  aspect: EquivalenceAspect
  label: string
  state: EquivalenceState
  /** Why a row is not verified, in plain words. */
  reason?: string
}

export interface EquivalenceSummary {
  rows: EquivalenceRow[]
  /** `matched` only when every one of the five aspects has matching source-reported digests. */
  overall: 'matched' | 'differs' | 'not_verified' | 'not_applicable'
}

/** Digests are compared only when BOTH are supplied with the same algorithm. Nothing else counts as verified. */
export function deriveEquivalence(status: ExperimentExecutionStatus): EquivalenceSummary {
  if (status.experiment.mode !== 'paired') {
    return { rows: REQUIRED_EQUIVALENCE.map((aspect) => ({ aspect, label: ASPECT_LABEL[aspect], state: 'not_applicable' as const })), overall: 'not_applicable' }
  }
  const rows: EquivalenceRow[] = REQUIRED_EQUIVALENCE.map((aspect) => {
    const e = status.equivalence.find((x) => x.aspect === aspect)
    const label = ASPECT_LABEL[aspect]
    if (!e || !e.baselineDigest || !e.protectedDigest) {
      return { aspect, label, state: 'not_verified' as const, reason: !e ? 'The source supplied no digests for this aspect.' : 'The source supplied fewer than both digests.' }
    }
    if (e.baselineDigest.algorithm !== e.protectedDigest.algorithm) return { aspect, label, state: 'not_verified' as const, reason: 'The digests use different algorithms, so they cannot be compared.' }
    return { aspect, label, state: e.baselineDigest.hex === e.protectedDigest.hex ? ('digests_match' as const) : ('digests_differ' as const) }
  })
  const overall = rows.some((r) => r.state === 'digests_differ') ? 'differs' : rows.every((r) => r.state === 'digests_match') ? 'matched' : 'not_verified'
  return { rows, overall }
}

/**
 * Checks that a NEW status does not contradict the last valid one. Returns the problems found (empty = consistent).
 * A violation is a contract fault of the source: the caller keeps the last valid state and pauses updates.
 */
export function progressionIssues(prev: ExperimentExecutionStatus, next: ExperimentExecutionStatus): string[] {
  const issues: string[] = []
  const rank = (l: ExecutionLifecycle) => (l === 'pending' ? 0 : l === 'running' ? 1 : 2)
  if (next.executionId !== prev.executionId) issues.push('The execution id changed.')
  if (isTerminal(prev.lifecycle) && next.lifecycle !== prev.lifecycle) issues.push(`The execution was ${prev.lifecycle} and is now reported as ${next.lifecycle}.`)
  else if (rank(next.lifecycle) < rank(prev.lifecycle)) issues.push(`The execution moved backwards from ${prev.lifecycle} to ${next.lifecycle}.`)
  for (const p of prev.conditions) {
    const n = next.conditions.find((c) => c.condition === p.condition)
    if (!n) {
      issues.push(`The ${p.condition} condition disappeared.`)
      continue
    }
    if (isTerminal(p.lifecycle)) {
      if (n.lifecycle !== p.lifecycle) issues.push(`The ${p.condition} condition was ${p.lifecycle} and is now ${n.lifecycle}.`)
      if (n.finishedAt !== p.finishedAt) issues.push(`The ${p.condition} condition’s finish time changed after it finished.`)
      if (n.resultAvailable !== p.resultAvailable) issues.push(`The ${p.condition} condition’s result availability changed after it finished.`)
    } else if (rank(n.lifecycle) < rank(p.lifecycle)) issues.push(`The ${p.condition} condition moved backwards from ${p.lifecycle} to ${n.lifecycle}.`)
  }
  for (const e of prev.events) {
    const n = next.events.find((x) => x.id === e.id)
    if (!n) issues.push(`Timeline event “${e.id}” disappeared.`)
    else if (n.seq !== e.seq || n.at !== e.at || n.kind !== e.kind || n.message !== e.message || n.condition !== e.condition) issues.push(`Timeline event “${e.id}” changed after it was reported.`)
  }
  return issues
}

/** Whether the start panel needs the two acknowledgements. */
export const needsAcknowledgement = (mode: ExecutionMode) => mode !== 'protected'

export interface StartInput {
  scenarioId: string
  agentId: string
  resourceIds: string[]
  mode: ExecutionMode
  /** True only after the user ticked both boxes. A record, not authorization. */
  acknowledged: boolean
}

/** The request body (without the idempotency key). Resource ids are sorted so equal choices are identical. */
export function buildExperimentRequest(i: StartInput): ScenarioExecutionRequest {
  return {
    scenarioId: i.scenarioId,
    experiment: {
      mode: i.mode,
      agentId: i.agentId,
      resourceIds: [...i.resourceIds].sort(),
      ...(i.mode === 'paired' ? { equivalenceRequired: [...REQUIRED_EQUIVALENCE] } : {}),
      ...(needsAcknowledgement(i.mode) && i.acknowledged ? { acknowledgements: { unprotectedBaseline: true as const, syntheticResourcesOnly: true as const } } : {}),
    },
  }
}

/** What the source says it is running must be what was asked for; anything else is shown, never hidden. */
export function echoMismatches(request: ScenarioExecutionRequest, status: ExperimentExecutionStatus): string[] {
  const out: string[] = []
  const e = request.experiment
  if (!e) return out
  if (status.scenarioId !== request.scenarioId) out.push(`scenario: asked for ${request.scenarioId}, the source is running ${status.scenarioId}`)
  if (status.experiment.mode !== e.mode) out.push(`mode: asked for ${e.mode}, the source is running ${status.experiment.mode}`)
  if (status.experiment.agentId !== e.agentId) out.push(`agent: asked for ${e.agentId}, the source is using ${status.experiment.agentId}`)
  if ([...status.experiment.resourceIds].sort().join('|') !== [...e.resourceIds].sort().join('|')) out.push('resources: the source is using a different set of resources')
  return out
}
