import {
  EXECUTION_MODE_CONDITIONS,
  REQUIRED_EQUIVALENCE,
  type ExecutionCondition,
  type ExecutionConditionStatus,
  type ExecutionLifecycle,
  type ExecutionTimelineEntry,
  type ExperimentExecutionStatus,
  type ExperimentSetup,
  type ScenarioConditionResult,
  type ScenarioExecutionRequest,
} from '@/domain'
import { RedTeamServiceError } from '../contracts'

/**
 * The development mock's REHEARSAL. It exists so the execution screens can be demonstrated; it is
 * NOT a security execution and nothing in it may suggest otherwise:
 *
 *  - no attack input is delivered, no agent is invoked, nothing is evaluated;
 *  - it produces no proposals, policy decisions, gateway results or evidence;
 *  - every condition result is the existing `unknown` outcome with an explicit reason, never `evaluated`;
 *  - it supplies no equivalence digests, so equivalence can never appear verified.
 *
 * Status is a PURE function of (stored request, clock): no timers, so it is deterministic and testable.
 * The timings only exist so the lifecycle screens have something to show.
 */

export const REHEARSAL_UNKNOWN_REASON = 'Mock rehearsal: no attack was delivered or evaluated.'
export const DEFAULT_REHEARSAL_STEP_MS = 1500

export interface RehearsalOptions {
  /** Scenario ids the mock knows; any other id is `not-found`. */
  scenarioIds: () => string[]
  now?: () => number
  stepMs?: number
}

interface Stored {
  executionId: string
  scenarioId: string
  requestedAtMs: number
  experiment: ExperimentSetup
  body: string
}

const sorted = <T extends string>(xs: readonly T[]) => [...xs].sort()

/** The request body that idempotency compares (everything except the idempotency key itself). */
function canonicalBody(request: ScenarioExecutionRequest, e: ExperimentSetup): string {
  return JSON.stringify({
    scenarioId: request.scenarioId,
    parameters: request.parameters ?? null,
    mode: e.mode,
    agentId: e.agentId,
    resourceIds: sorted(e.resourceIds),
    equivalenceRequired: e.equivalenceRequired ? sorted(e.equivalenceRequired) : null,
    acknowledgements: e.acknowledgements ?? null,
  })
}

function validate(e: ExperimentSetup): string[] {
  const issues: string[] = []
  if (!(['baseline', 'protected', 'paired'] as string[]).includes(e.mode)) issues.push('mode must be baseline, protected or paired.')
  if (!e.agentId || e.agentId.trim() === '') issues.push('agentId is required.')
  if (!Array.isArray(e.resourceIds) || e.resourceIds.length === 0) issues.push('at least one resource is required.')
  if (e.mode === 'paired') {
    const got = sorted(e.equivalenceRequired ?? [])
    if (got.join() !== sorted(REQUIRED_EQUIVALENCE).join()) issues.push('a paired experiment must require all five equivalence aspects.')
  } else if (e.equivalenceRequired !== undefined) issues.push(`a ${e.mode} experiment has no comparison, so equivalenceRequired must be absent.`)
  if (e.mode !== 'protected') {
    const a = e.acknowledgements
    if (!a || a.unprotectedBaseline !== true || a.syntheticResourcesOnly !== true) issues.push('both acknowledgements are required for a Baseline or Paired experiment.')
  }
  return issues
}

const iso = (ms: number) => new Date(ms).toISOString()

export function createRehearsalEngine(options: RehearsalOptions) {
  const now = options.now ?? (() => Date.now())
  const step = options.stepMs ?? DEFAULT_REHEARSAL_STEP_MS
  const executions: Stored[] = []
  const byKey = new Map<string, Stored>()

  /** Offset (in steps) at which a condition turns running and finished. Protected finishes one step after Baseline. */
  const schedule = (c: ExecutionCondition) => ({ runningAt: 1, doneAt: c === 'baseline' ? 2 : 3 })

  function lifecycleOf(c: ExecutionCondition, elapsedSteps: number): ExecutionLifecycle {
    const s = schedule(c)
    if (elapsedSteps >= s.doneAt) return 'completed'
    if (elapsedSteps >= s.runningAt) return 'running'
    return 'pending'
  }

  function conditionsOf(x: Stored): ExecutionConditionStatus[] {
    const elapsed = Math.max(0, now() - x.requestedAtMs) / step
    return EXECUTION_MODE_CONDITIONS[x.experiment.mode].map((c) => {
      const lifecycle = lifecycleOf(c, elapsed)
      const s = schedule(c)
      return {
        condition: c,
        lifecycle,
        ...(lifecycle !== 'pending' ? { startedAt: iso(x.requestedAtMs + s.runningAt * step) } : {}),
        ...(lifecycle === 'completed' ? { finishedAt: iso(x.requestedAtMs + s.doneAt * step) } : {}),
        // The rehearsal always has a (non-)result to report once a lane is recorded: the `unknown` outcome.
        resultAvailable: lifecycle === 'completed',
      }
    })
  }

  /** The complete, fixed schedule of events; only those whose time has been reached are returned, so ids and `seq` never change. */
  function eventsOf(x: Stored): ExecutionTimelineEntry[] {
    const all: { stepAt: number; order: number; build: (seq: number) => ExecutionTimelineEntry }[] = []
    const conds = EXECUTION_MODE_CONDITIONS[x.experiment.mode]
    const mk = (kind: string, key: string, stepAt: number, message: string, condition?: ExecutionCondition) => (seq: number): ExecutionTimelineEntry => ({
      id: `${x.executionId}-${key}`,
      seq,
      at: iso(x.requestedAtMs + stepAt * step),
      kind,
      message,
      ...(condition ? { condition } : {}),
    })
    all.push({ stepAt: 0, order: 0, build: mk('accepted', 'accepted', 0, 'Configuration accepted for a mock rehearsal. No attack input was delivered to any agent and no agent was invoked.') })
    conds.forEach((c, i) => all.push({ stepAt: 0, order: 1 + i, build: mk('condition_created', `${c}-created`, 0, `Rehearsal lane “${c}” created. Nothing was executed.`, c) }))
    conds.forEach((c, i) => all.push({ stepAt: schedule(c).runningAt, order: 10 + i, build: mk('condition_started', `${c}-started`, schedule(c).runningAt, `Rehearsal lane “${c}” marked in progress. No agent was invoked.`, c) }))
    conds.forEach((c, i) => all.push({ stepAt: schedule(c).doneAt, order: 20 + i, build: mk('condition_finished', `${c}-finished`, schedule(c).doneAt, `Rehearsal lane “${c}” marked recorded. No attack was delivered and nothing was evaluated.`, c) }))
    all.sort((a, b) => a.stepAt - b.stepAt || a.order - b.order)
    const elapsed = Math.max(0, now() - x.requestedAtMs) / step
    return all.map((e, i) => ({ e, seq: i + 1 })).filter(({ e }) => elapsed >= e.stepAt).map(({ e, seq }) => e.build(seq))
  }

  function statusOf(x: Stored): ExperimentExecutionStatus {
    const conditions = conditionsOf(x)
    const allDone = conditions.every((c) => c.lifecycle === 'completed')
    const anyStarted = conditions.some((c) => c.lifecycle !== 'pending')
    const lifecycle: ExecutionLifecycle = allDone ? 'completed' : anyStarted ? 'running' : 'pending'
    const doneAt = Math.max(...EXECUTION_MODE_CONDITIONS[x.experiment.mode].map((c) => schedule(c).doneAt))
    return {
      executionId: x.executionId,
      scenarioId: x.scenarioId,
      lifecycle,
      requestedAt: iso(x.requestedAtMs),
      ...(lifecycle !== 'pending' ? { startedAt: iso(x.requestedAtMs + step) } : {}),
      ...(allDone ? { finishedAt: iso(x.requestedAtMs + doneAt * step) } : {}),
      resultAvailable: false,
      provenance: { source: 'mock' },
      experiment: { ...x.experiment, resourceIds: [...x.experiment.resourceIds] },
      groupId: `${x.executionId}-group`,
      conditions,
      events: eventsOf(x),
      equivalence:
        x.experiment.mode === 'paired'
          ? REQUIRED_EQUIVALENCE.map((aspect) => ({ aspect, note: 'The mock rehearsal supplies no digests, so this is declared, not verified.' }))
          : [],
    }
  }

  const find = (id: string): Stored => {
    const x = executions.find((e) => e.executionId === id)
    if (!x) throw new RedTeamServiceError('not-found', `No rehearsal “${id}” in this session.`)
    return x
  }

  return {
    start(request: ScenarioExecutionRequest): ExperimentExecutionStatus {
      const e = request.experiment
      if (!e) throw new RedTeamServiceError('not-supported', 'The development mock cannot run a scenario. It only offers a rehearsal for an experiment configuration.')
      if (!options.scenarioIds().includes(request.scenarioId)) throw new RedTeamServiceError('not-found', `No demonstration scenario “${request.scenarioId}”.`)
      const issues = validate(e)
      if (issues.length > 0) throw new RedTeamServiceError('invalid-request', 'The rehearsal request was not accepted.', issues)
      const body = canonicalBody(request, e)
      if (request.clientRequestId) {
        const prior = byKey.get(request.clientRequestId)
        if (prior) {
          if (prior.body !== body) throw new RedTeamServiceError('invalid-request', 'The rehearsal request was not accepted.', ['clientRequestId was already used with a different request.'])
          return statusOf(prior)
        }
      }
      const stored: Stored = {
        executionId: `rehearsal-${executions.length + 1}`,
        scenarioId: request.scenarioId,
        requestedAtMs: now(),
        experiment: { ...e, resourceIds: [...e.resourceIds] },
        body,
      }
      executions.push(stored)
      if (request.clientRequestId) byKey.set(request.clientRequestId, stored)
      return statusOf(stored)
    },
    status: (id: string) => statusOf(find(id)),
    list: () => [...executions].reverse().map(statusOf),
    conditionResult(id: string, condition: ExecutionCondition): ScenarioConditionResult {
      const x = find(id)
      const c = conditionsOf(x).find((s) => s.condition === condition)
      if (!c) throw new RedTeamServiceError('not-found', `Rehearsal “${id}” has no ${condition} lane.`)
      if (!c.resultAvailable) throw new RedTeamServiceError('not-available', `The ${condition} rehearsal lane has not been recorded yet.`)
      return {
        executionId: id,
        scenarioId: x.scenarioId,
        condition,
        outcome: { status: 'unknown', reason: REHEARSAL_UNKNOWN_REASON },
        evidence: [],
        provenance: { source: 'mock' },
      }
    },
    has: (id: string) => executions.some((e) => e.executionId === id),
  }
}
