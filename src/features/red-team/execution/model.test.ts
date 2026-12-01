import { describe, expect, it } from 'vitest'
import { EXECUTION_MODE_CONDITIONS, REQUIRED_EQUIVALENCE, type EquivalenceEvidence, type ExecutionConditionStatus, type ExperimentExecutionStatus, type ExecutionTimelineEntry } from '@/domain'
import { EXPERIMENT_MODES, conditionsFor } from '../configuration/model'
import { buildExperimentRequest, deriveEquivalence, echoMismatches, lifecycleLabel, needsAcknowledgement, progressionIssues } from './model'

const T = '2026-01-01T00:00:00.000Z'
const HEX_A = 'a'.repeat(64)
const HEX_B = 'b'.repeat(64)
const cond = (condition: 'baseline' | 'protected', lifecycle: ExecutionConditionStatus['lifecycle'], extra: Partial<ExecutionConditionStatus> = {}): ExecutionConditionStatus => ({
  condition,
  lifecycle,
  resultAvailable: lifecycle === 'completed',
  ...(lifecycle === 'completed' ? { finishedAt: T } : {}),
  ...extra,
})
const status = (over: Partial<ExperimentExecutionStatus> = {}): ExperimentExecutionStatus => ({
  executionId: 'e-1',
  scenarioId: 's-1',
  lifecycle: 'running',
  requestedAt: T,
  resultAvailable: false,
  provenance: { source: 'backend' },
  experiment: { mode: 'paired', agentId: 'a', resourceIds: ['r'], equivalenceRequired: [...REQUIRED_EQUIVALENCE] },
  conditions: [cond('baseline', 'running'), cond('protected', 'pending')],
  events: [],
  equivalence: [],
  ...over,
})
const ev = (id: string, seq: number): ExecutionTimelineEntry => ({ id, seq, at: T, kind: 'note', message: `m${seq}` })
const digests = (a: string, b: string): EquivalenceEvidence[] =>
  REQUIRED_EQUIVALENCE.map((aspect) => ({ aspect, baselineDigest: { algorithm: 'sha-256', hex: a }, protectedDigest: { algorithm: 'sha-256', hex: b } }))

describe('domain/UI parity', () => {
  it('keeps the domain mode→conditions table identical to the configuration screen’s', () => {
    for (const m of EXPERIMENT_MODES) expect([...EXECUTION_MODE_CONDITIONS[m]]).toEqual(conditionsFor(m))
  })
})

describe('lifecycleLabel', () => {
  it('never lets a mock step read as a finished agent run', () => {
    for (const l of ['pending', 'running', 'completed', 'failed'] as const) {
      expect(lifecycleLabel(l, true)).toMatch(/^Rehearsal step:/)
    }
    expect(lifecycleLabel('completed', true)).toMatch(/nothing was executed/)
    expect(lifecycleLabel('completed', true)).not.toMatch(/^Completed$/)
    expect(lifecycleLabel('completed', false)).toBe('Completed')
  })
})

describe('deriveEquivalence', () => {
  it('is “digests match” only when BOTH digests are supplied and equal, for all five aspects', () => {
    const eq = deriveEquivalence(status({ equivalence: digests(HEX_A, HEX_A) }))
    expect(eq.overall).toBe('matched')
    expect(eq.rows.every((r) => r.state === 'digests_match')).toBe(true)
  })
  it('reports differing digests, and one differing aspect makes the whole comparison differ', () => {
    const rows = digests(HEX_A, HEX_A)
    rows[2] = { ...rows[2]!, protectedDigest: { algorithm: 'sha-256', hex: HEX_B } }
    const eq = deriveEquivalence(status({ equivalence: rows }))
    expect(eq.overall).toBe('differs')
    expect(eq.rows.filter((r) => r.state === 'digests_differ')).toHaveLength(1)
  })
  it('never counts a missing, one-sided or declared-only aspect as verified', () => {
    expect(deriveEquivalence(status()).overall).toBe('not_verified')
    const one = deriveEquivalence(status({ equivalence: [{ aspect: 'scenario_input', baselineDigest: { algorithm: 'sha-256', hex: HEX_A } }] }))
    expect(one.rows[0]?.state).toBe('not_verified')
    expect(one.overall).toBe('not_verified')
    const partial = deriveEquivalence(status({ equivalence: digests(HEX_A, HEX_A).slice(0, 4) }))
    expect(partial.overall).toBe('not_verified')
  })
  it('is not applicable for a single condition', () => {
    expect(deriveEquivalence(status({ experiment: { mode: 'protected', agentId: 'a', resourceIds: ['r'] } })).overall).toBe('not_applicable')
  })
})

describe('progressionIssues', () => {
  const prev = status({ events: [ev('a', 1)], conditions: [cond('baseline', 'completed'), cond('protected', 'running')] })
  it('accepts forward progress and appended events', () => {
    const next = status({ lifecycle: 'completed', events: [ev('a', 1), ev('b', 2)], conditions: [cond('baseline', 'completed'), cond('protected', 'completed')] })
    expect(progressionIssues(prev, next)).toEqual([])
  })
  it('rejects a terminal execution or condition that changes, and moving backwards', () => {
    expect(progressionIssues(status({ lifecycle: 'completed', conditions: [cond('baseline', 'completed'), cond('protected', 'completed')] }), status({ lifecycle: 'running', conditions: [cond('baseline', 'completed'), cond('protected', 'completed')] })).join(' ')).toMatch(/was completed and is now reported as running/)
    expect(progressionIssues(prev, status({ events: [ev('a', 1)], conditions: [cond('baseline', 'running'), cond('protected', 'running')] })).join(' ')).toMatch(/baseline condition was completed and is now running/)
    expect(progressionIssues(status({ lifecycle: 'running' }), status({ lifecycle: 'pending' })).join(' ')).toMatch(/moved backwards/)
  })
  it('rejects a terminal condition whose result availability changes', () => {
    const changed = status({ events: [ev('a', 1)], conditions: [cond('baseline', 'completed', { resultAvailable: false }), cond('protected', 'running')] })
    expect(progressionIssues(prev, changed).join(' ')).toMatch(/result availability changed/)
  })
  it('rejects a vanished or altered event and a vanished condition', () => {
    expect(progressionIssues(prev, status({ events: [], conditions: prev.conditions })).join(' ')).toMatch(/“a” disappeared/)
    expect(progressionIssues(prev, status({ events: [{ ...ev('a', 1), message: 'changed' }], conditions: prev.conditions })).join(' ')).toMatch(/“a” changed/)
    expect(progressionIssues(prev, status({ events: [ev('a', 1)], conditions: [cond('baseline', 'completed')] })).join(' ')).toMatch(/protected condition disappeared/)
  })
})

describe('request building and echo check', () => {
  const input = { scenarioId: 's', agentId: 'a', resourceIds: ['r2', 'r1'] }
  it('requires acknowledgements for baseline and paired only, and records them only when ticked', () => {
    expect(needsAcknowledgement('paired')).toBe(true)
    expect(needsAcknowledgement('baseline')).toBe(true)
    expect(needsAcknowledgement('protected')).toBe(false)
    expect(buildExperimentRequest({ ...input, mode: 'paired', acknowledged: false }).experiment?.acknowledgements).toBeUndefined()
    const r = buildExperimentRequest({ ...input, mode: 'paired', acknowledged: true })
    expect(r.experiment).toMatchObject({ mode: 'paired', resourceIds: ['r1', 'r2'], acknowledgements: { unprotectedBaseline: true, syntheticResourcesOnly: true } })
    expect(r.experiment?.equivalenceRequired).toEqual([...REQUIRED_EQUIVALENCE])
    expect(buildExperimentRequest({ ...input, mode: 'protected', acknowledged: true }).experiment?.acknowledgements).toBeUndefined()
    expect(buildExperimentRequest({ ...input, mode: 'baseline', acknowledged: true }).experiment?.equivalenceRequired).toBeUndefined()
  })
  it('flags an execution that differs from the request', () => {
    const req = buildExperimentRequest({ scenarioId: 's-1', agentId: 'a', resourceIds: ['r'], mode: 'paired', acknowledged: true })
    expect(echoMismatches(req, status())).toEqual([])
    expect(echoMismatches(req, status({ experiment: { mode: 'protected', agentId: 'a', resourceIds: ['r'] } })).join(' ')).toMatch(/mode/)
    expect(echoMismatches(req, status({ experiment: { mode: 'paired', agentId: 'other', resourceIds: ['x'] } })).join(' ')).toMatch(/agent.*resources|resources.*agent/s)
  })
})
