import { describe, expect, it } from 'vitest'
import { REQUIRED_EQUIVALENCE, isExecutionComplete } from '@/domain'
import { RedTeamServiceError } from '../contracts'
import { mapConditionResult, mapExperimentExecutionStatus, toExperimentRequestTransport } from './executionMapping'

const P = { source: 'backend' } as const
const T0 = '2026-01-01T00:00:00.000Z'
const T1 = '2026-01-01T00:00:01.000Z'
const T2 = '2026-01-01T00:00:02.000Z'
const HEX = 'a'.repeat(64)

const issues = (fn: () => unknown): string[] => {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(RedTeamServiceError)
    expect((e as RedTeamServiceError).code).toBe('invalid-data')
    return (e as RedTeamServiceError).issues
  }
  throw new Error('expected the mapper to throw')
}

const setup = (mode: string) => ({
  mode,
  agent_id: 'agent-finance',
  resource_ids: ['r-1'],
  ...(mode === 'paired' ? { equivalence_required: [...REQUIRED_EQUIVALENCE] } : {}),
})
const cond = (condition: string, status = 'completed', extra: Record<string, unknown> = {}) => ({
  condition,
  status,
  result_available: status === 'completed',
  ...(status !== 'pending' ? { started_at: T1 } : {}),
  ...(status === 'completed' || status === 'failed' ? { finished_at: T2 } : {}),
  ...extra,
})
const status = (over: Record<string, unknown> = {}) => ({
  execution_id: 'e-1',
  scenario_id: 's-1',
  status: 'completed',
  requested_at: T0,
  experiment: setup('paired'),
  conditions: [cond('baseline'), cond('protected')],
  events: [],
  equivalence: [],
  ...over,
})

describe('experiment execution status mapping', () => {
  it('maps a completed paired execution, normalising baseline then protected and tagging provenance', () => {
    const m = mapExperimentExecutionStatus(status({ conditions: [cond('protected'), cond('baseline')], group_id: 'g-1' }), P)
    expect(m.conditions.map((c) => c.condition)).toEqual(['baseline', 'protected'])
    expect(m.groupId).toBe('g-1')
    expect(m.provenance).toEqual(P)
    expect(isExecutionComplete(m)).toBe(true)
  })

  it('does not read provenance from the wire', () => {
    const m = mapExperimentExecutionStatus(status({ provenance: { source: 'mock' }, source: 'mock' }), P)
    expect(m.provenance).toEqual({ source: 'backend' })
  })

  it('accepts protected-only and baseline-only executions with a single condition and no equivalence', () => {
    const p = mapExperimentExecutionStatus(status({ experiment: setup('protected'), conditions: [cond('protected')] }), P)
    expect(p.conditions).toHaveLength(1)
    expect(p.experiment.mode).toBe('protected')
    const b = mapExperimentExecutionStatus(status({ experiment: setup('baseline'), conditions: [cond('baseline')] }), P)
    expect(b.conditions[0]?.condition).toBe('baseline')
  })

  it('treats a failed execution with no conditions as complete and keeps the reason without inventing one', () => {
    const m = mapExperimentExecutionStatus(status({ status: 'failed', error: 'Could not prepare the resources.', conditions: [] }), P)
    expect(m.failureReason).toBe('Could not prepare the resources.')
    expect(isExecutionComplete(m)).toBe(true)
    const none = mapExperimentExecutionStatus(status({ status: 'failed', conditions: [] }), P)
    expect(none.failureReason).toBeUndefined()
  })

  it('keeps a failed execution incomplete while a created condition is still running', () => {
    const m = mapExperimentExecutionStatus(status({ status: 'failed', error: 'x', conditions: [cond('baseline', 'completed'), cond('protected', 'running')] }), P)
    expect(isExecutionComplete(m)).toBe(false)
  })

  it('requires the arrays rather than defaulting them', () => {
    for (const key of ['conditions', 'events', 'equivalence']) {
      const raw = status() as Record<string, unknown>
      delete raw[key]
      expect(issues(() => mapExperimentExecutionStatus(raw, P)).join(' ')).toContain(`“${key}” must be a list`)
    }
  })

  it('rejects contradictions between execution, mode and conditions', () => {
    expect(issues(() => mapExperimentExecutionStatus(status({ conditions: [cond('baseline'), cond('baseline')] }), P)).join(' ')).toMatch(/more than once/)
    expect(issues(() => mapExperimentExecutionStatus(status({ experiment: setup('protected'), conditions: [cond('baseline')] }), P)).join(' ')).toMatch(/does not run/)
    expect(issues(() => mapExperimentExecutionStatus(status({ conditions: [cond('baseline')] }), P)).join(' ')).toMatch(/must list baseline and protected/)
    expect(issues(() => mapExperimentExecutionStatus(status({ conditions: [cond('baseline'), cond('protected', 'running')] }), P)).join(' ')).toMatch(/not finished/)
    expect(issues(() => mapExperimentExecutionStatus(status({ status: 'running', conditions: [], events: [] }), P)).join(' ')).toMatch(/must list/)
  })

  it('rejects an error on a non-failed lifecycle and result_available before a condition is terminal', () => {
    expect(issues(() => mapExperimentExecutionStatus(status({ error: 'x' }), P)).join(' ')).toMatch(/only allowed when status is failed/)
    const bad = cond('protected', 'running', { result_available: true })
    expect(issues(() => mapExperimentExecutionStatus(status({ status: 'running', conditions: [cond('baseline'), bad] }), P)).join(' ')).toMatch(/false until the condition is terminal/)
  })

  it('validates the timeline: unique ids, strictly increasing seq, non-decreasing time', () => {
    const ev = (id: string, seq: number, at: string) => ({ id, seq, at, kind: 'note', message: 'm' })
    const ok = mapExperimentExecutionStatus(status({ events: [ev('a', 1, T0), ev('b', 2, T1)] }), P)
    expect(ok.events.map((e) => e.id)).toEqual(['a', 'b'])
    expect(issues(() => mapExperimentExecutionStatus(status({ events: [ev('a', 1, T0), ev('a', 2, T1)] }), P)).join(' ')).toMatch(/used twice/)
    expect(issues(() => mapExperimentExecutionStatus(status({ events: [ev('a', 2, T0), ev('b', 2, T1)] }), P)).join(' ')).toMatch(/does not increase/)
    expect(issues(() => mapExperimentExecutionStatus(status({ events: [ev('a', 1, T1), ev('b', 2, T0)] }), P)).join(' ')).toMatch(/goes backwards/)
  })

  it('validates equivalence digests and aspects, and forbids rows for a single-condition mode', () => {
    const ok = mapExperimentExecutionStatus(status({ equivalence: [{ aspect: 'scenario_input', baseline_digest: { algorithm: 'sha-256', hex: HEX }, protected_digest: { algorithm: 'sha-256', hex: HEX } }] }), P)
    expect(ok.equivalence[0]?.baselineDigest?.hex).toBe(HEX)
    expect(issues(() => mapExperimentExecutionStatus(status({ equivalence: [{ aspect: 'nope' }] }), P)).join(' ')).toMatch(/unknown aspect/)
    expect(issues(() => mapExperimentExecutionStatus(status({ equivalence: [{ aspect: 'scenario_input', baseline_digest: { algorithm: 'sha-256', hex: 'XYZ' } }] }), P)).join(' ')).toMatch(/64 lower-case hex/)
    expect(issues(() => mapExperimentExecutionStatus(status({ experiment: setup('protected'), conditions: [cond('protected')], equivalence: [{ aspect: 'scenario_input' }] }), P)).join(' ')).toMatch(/no comparison/)
  })

  it('reports every problem at once', () => {
    const list = issues(() => mapExperimentExecutionStatus({ status: 'weird', experiment: { mode: 'x' } }, P))
    expect(list.length).toBeGreaterThan(4)
  })
})

describe('condition result mapping', () => {
  const raw = { execution_id: 'e-1', scenario_id: 's-1', condition: 'protected', outcome: { status: 'unknown', reason: 'Could not decide.' }, run_id: 'run-9' }
  it('maps the outcome unchanged and attaches adapter-assigned provenance', () => {
    expect(mapConditionResult(raw, P)).toEqual({ executionId: 'e-1', scenarioId: 's-1', condition: 'protected', outcome: { status: 'unknown', reason: 'Could not decide.' }, evidence: [], runId: 'run-9', provenance: P })
  })
  it('rejects an unknown condition and an outcome with a missing finding (never read as “no”)', () => {
    expect(issues(() => mapConditionResult({ ...raw, condition: 'both' }, P)).join(' ')).toMatch(/“condition” must be one of/)
    expect(issues(() => mapConditionResult({ ...raw, outcome: { attempted: true } }, P)).join(' ')).toMatch(/not treated as “no”/)
  })
})

describe('request transport', () => {
  it('sorts resource ids so identical choices are byte-identical, and never invents fields', () => {
    const t = toExperimentRequestTransport({ scenarioId: 's', clientRequestId: 'c', experiment: { mode: 'protected', agentId: 'a', resourceIds: ['b', 'a'] } })
    expect(t).toEqual({ scenario_id: 's', client_request_id: 'c', experiment: { mode: 'protected', agent_id: 'a', resource_ids: ['a', 'b'] } })
  })
})
