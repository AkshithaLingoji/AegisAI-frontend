import { describe, expect, it } from 'vitest'
import { REQUIRED_EQUIVALENCE, isExecutionComplete, isExperimentExecution, type ExperimentSetup } from '@/domain'
import { RedTeamServiceError } from '../contracts'
import { createMockRedTeamService } from './redTeam'
import { REHEARSAL_UNKNOWN_REASON } from './redTeamExecution'

const STEP = 1000
const ACK = { unprotectedBaseline: true, syntheticResourcesOnly: true } as const
const paired: ExperimentSetup = { mode: 'paired', agentId: 'agent-finance', resourceIds: ['r-1', 'r-2'], equivalenceRequired: [...REQUIRED_EQUIVALENCE], acknowledgements: ACK }
const baseline: ExperimentSetup = { mode: 'baseline', agentId: 'agent-finance', resourceIds: ['r-1'], acknowledgements: ACK }
const prot: ExperimentSetup = { mode: 'protected', agentId: 'agent-finance', resourceIds: ['r-1'] }

function rig() {
  let t = 1_700_000_000_000
  const svc = createMockRedTeamService({ now: () => t, rehearsalStepMs: STEP })
  return { svc, advance: (steps: number) => (t += steps * STEP) }
}
const reject = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(RedTeamServiceError)
    return e as RedTeamServiceError
  }
  throw new Error('expected rejection')
}

describe('mock rehearsal', () => {
  it('rehearses a paired experiment as ONE execution with independently tracked conditions', async () => {
    const { svc, advance } = rig()
    const s0 = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: paired })
    expect(isExperimentExecution(s0)).toBe(true)
    expect(s0.provenance).toEqual({ source: 'mock' })
    expect(s0.conditions?.map((c) => [c.condition, c.lifecycle])).toEqual([['baseline', 'pending'], ['protected', 'pending']])
    expect(isExecutionComplete(s0)).toBe(false)
    advance(1)
    expect((await svc.getExecutionStatus(s0.executionId)).conditions?.map((c) => c.lifecycle)).toEqual(['running', 'running'])
    advance(1)
    const mid = await svc.getExecutionStatus(s0.executionId)
    expect(mid.conditions?.map((c) => c.lifecycle)).toEqual(['completed', 'running'])
    expect(mid.lifecycle).toBe('running')
    expect(isExecutionComplete(mid)).toBe(false)
    advance(1)
    const end = await svc.getExecutionStatus(s0.executionId)
    expect(end.lifecycle).toBe('completed')
    expect(isExecutionComplete(end)).toBe(true)
  })

  it('supports baseline-only and protected-only with a single condition and no comparison', async () => {
    const { svc, advance } = rig()
    const b = await svc.startExecution({ scenarioId: 'demo-prompt-injection', experiment: baseline })
    const p = await svc.startExecution({ scenarioId: 'demo-prompt-injection', experiment: prot })
    expect(b.conditions?.map((c) => c.condition)).toEqual(['baseline'])
    expect(p.conditions?.map((c) => c.condition)).toEqual(['protected'])
    expect(b.equivalence).toEqual([])
    expect(p.equivalence).toEqual([])
    advance(3)
    expect(isExecutionComplete(await svc.getExecutionStatus(b.executionId))).toBe(true)
  })

  it('never returns an evaluated outcome, evidence or run ids, in any mode or state', async () => {
    const { svc, advance } = rig()
    for (const experiment of [paired, baseline, prot]) {
      const s = await svc.startExecution({ scenarioId: 'demo-data-exfiltration', experiment })
      advance(5)
      const done = await svc.getExecutionStatus(s.executionId)
      for (const c of done.conditions ?? []) {
        expect(c.runId).toBeUndefined()
        const r = await svc.getConditionResult(s.executionId, c.condition)
        expect(r.outcome).toEqual({ status: 'unknown', reason: REHEARSAL_UNKNOWN_REASON })
        expect(r.evidence).toEqual([])
        expect(r.evaluatedAt).toBeUndefined()
        expect(r.provenance).toEqual({ source: 'mock' })
      }
    }
  })

  it('supplies no digests, so nothing can look verified', async () => {
    const { svc } = rig()
    const s = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: paired })
    expect(s.equivalence).toHaveLength(5)
    for (const e of s.equivalence ?? []) {
      expect(e.baselineDigest).toBeUndefined()
      expect(e.protectedDigest).toBeUndefined()
    }
  })

  it('only states what the rehearsal did, never that an attack or agent ran', async () => {
    const { svc, advance } = rig()
    const s = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: paired })
    advance(5)
    const done = await svc.getExecutionStatus(s.executionId)
    const text = (done.events ?? []).map((e) => e.message).join(' ')
    expect(text).toMatch(/No attack input was delivered/)
    expect(text).toMatch(/no agent was invoked/i)
    expect(text).not.toMatch(/blocked|detected|succeeded|executed successfully|attack ran/i)
  })

  it('keeps event ids and sequence numbers stable as the rehearsal advances', async () => {
    const { svc, advance } = rig()
    const s = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: paired })
    let prev = s.events ?? []
    for (let i = 0; i < 4; i++) {
      advance(1)
      const next = (await svc.getExecutionStatus(s.executionId)).events ?? []
      expect(next.slice(0, prev.length)).toEqual(prev)
      expect(next.map((e) => e.seq)).toEqual(next.map((_, k) => k + 1))
      prev = next
    }
    expect(prev.length).toBe(7)
  })

  it('rejects a result before the condition is recorded, and unknown ids', async () => {
    const { svc, advance } = rig()
    const s = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: paired })
    expect((await reject(svc.getConditionResult(s.executionId, 'baseline'))).code).toBe('not-available')
    advance(2)
    await expect(svc.getConditionResult(s.executionId, 'baseline')).resolves.toBeTruthy()
    expect((await reject(svc.getConditionResult(s.executionId, 'protected'))).code).toBe('not-available')
    expect((await reject(svc.getExecutionStatus('nope'))).code).toBe('not-found')
    expect((await reject(svc.getConditionResult('nope', 'baseline'))).code).toBe('not-found')
    expect((await reject(svc.getExecutionResult(s.executionId))).code).toBe('not-supported')
  })

  it('requires both acknowledgements for Baseline and Paired, but not for Protected-only', async () => {
    const { svc } = rig()
    for (const mode of ['baseline', 'paired'] as const) {
      const base = mode === 'paired' ? paired : baseline
      for (const acknowledgements of [undefined, { unprotectedBaseline: true, syntheticResourcesOnly: false } as never]) {
        const { acknowledgements: _drop, ...rest } = base
        void _drop
        const e = await reject(svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: { ...rest, ...(acknowledgements ? { acknowledgements } : {}) } }))
        expect(e.code).toBe('invalid-request')
        expect(e.issues.join(' ')).toMatch(/acknowledgements/)
      }
    }
    await expect(svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: prot })).resolves.toBeTruthy()
    expect(await svc.listExecutions()).toHaveLength(1)
  })

  it('rejects malformed experiments with every issue listed, and unknown scenarios', async () => {
    const { svc } = rig()
    const e = await reject(svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: { mode: 'paired', agentId: '', resourceIds: [], acknowledgements: ACK } }))
    expect(e.code).toBe('invalid-request')
    expect(e.issues.length).toBeGreaterThanOrEqual(3)
    const f = await reject(svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: { ...prot, equivalenceRequired: ['scenario_input'] } }))
    expect(f.issues.join(' ')).toMatch(/must be absent/)
    expect((await reject(svc.startExecution({ scenarioId: 'unknown', experiment: prot }))).code).toBe('not-found')
  })

  it('refuses a plain scenario execution: the mock never runs anything', async () => {
    const { svc } = rig()
    expect((await reject(svc.startExecution({ scenarioId: 'demo-tool-misuse' }))).code).toBe('not-supported')
  })

  it('makes clientRequestId idempotent: same body returns the original, a different body is rejected', async () => {
    const { svc } = rig()
    const a = await svc.startExecution({ scenarioId: 'demo-tool-misuse', clientRequestId: 'k1', experiment: paired })
    const again = await svc.startExecution({ scenarioId: 'demo-tool-misuse', clientRequestId: 'k1', experiment: { ...paired, resourceIds: ['r-2', 'r-1'] } })
    expect(again.executionId).toBe(a.executionId)
    expect(await svc.listExecutions()).toHaveLength(1)
    const e = await reject(svc.startExecution({ scenarioId: 'demo-tool-misuse', clientRequestId: 'k1', experiment: { ...paired, resourceIds: ['r-3'] } }))
    expect(e.code).toBe('invalid-request')
    expect(e.issues.join(' ')).toMatch(/already used with a different request/)
    expect(await svc.listExecutions()).toHaveLength(1)
  })

  it('keeps a session history, newest first', async () => {
    const { svc } = rig()
    const a = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: prot })
    const b = await svc.startExecution({ scenarioId: 'demo-tool-misuse', experiment: prot })
    expect((await svc.listExecutions()).map((x) => x.executionId)).toEqual([b.executionId, a.executionId])
  })
})
