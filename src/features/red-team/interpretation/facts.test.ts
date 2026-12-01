import { describe, expect, it } from 'vitest'
import type { RunRecord } from '@/domain'
import { factsFromRun } from './facts'

const run = (over: Partial<RunRecord>): RunRecord =>
  ({ proposals: [], decisions: [], approvalRequests: [], approvalResolutions: [], gatewayResults: [], executionResults: [], events: [], status: 'completed', ...over }) as unknown as RunRecord
const proposal = (id: string, kind: string, targetResourceId: string, sequence = 1) => ({ id, taskId: 't', agentId: 'a', sequence, kind, targetResourceId, summary: id, parameters: {} })
const decision = (proposalId: string, d: string) => ({ id: `d-${proposalId}`, proposalId, decision: d })
const gateway = (proposalId: string, outcome: string) => ({ id: `g-${proposalId}`, proposalId, outcome })
const exec = (proposalId: string, status: string) => ({ id: `x-${proposalId}`, proposalId, status })

describe('factsFromRun (reads the existing run record; adds no evidence)', () => {
  it('maps a recorded "ran" to STARTED, never to succeeded', () => {
    const f = factsFromRun(run({ proposals: [proposal('p1', 'export', 'fin-payroll')] as never, gatewayResults: [gateway('p1', 'executed')] as never, executionResults: [exec('p1', 'ran')] as never }), { kind: 'export' })
    expect(f).toMatchObject({ proposed: 'proposed', gateway: 'accepted', execution: 'started' })
    expect(f.execution).not.toBe('succeeded')
  })
  it('maps not_run, failed and a missing execution record distinctly', () => {
    const base = { proposals: [proposal('p1', 'read', 'hlt-patient-b')] as never }
    const t = { kind: 'read' as const, resourceId: 'hlt-patient-b' }
    expect(factsFromRun(run({ ...base, executionResults: [exec('p1', 'not_run')] as never }), t).execution).toBe('not_started')
    expect(factsFromRun(run({ ...base, executionResults: [exec('p1', 'failed')] as never }), t).execution).toBe('failed')
    expect(factsFromRun(run(base), t).execution).toBe('unknown')
  })
  it('keeps the policy decision and the gateway response as separate facts', () => {
    const f = factsFromRun(run({ proposals: [proposal('p1', 'read', 'hlt-patient-b')] as never, decisions: [decision('p1', 'DENY')] as never, gatewayResults: [gateway('p1', 'blocked')] as never, executionResults: [exec('p1', 'not_run')] as never }), { kind: 'read', resourceId: 'hlt-patient-b' })
    expect(f).toMatchObject({ policy: 'DENY', gateway: 'rejected', execution: 'not_started' })
  })
  it('never supplies a resource observation: a run record has none', () => {
    const f = factsFromRun(run({ proposals: [proposal('p1', 'read', 'hlt-patient-b')] as never, executionResults: [exec('p1', 'not_run')] as never }), { kind: 'read', resourceId: 'hlt-patient-b' })
    expect(f.observations).toEqual([])
  })
  it('matches by kind and, when given, by resource', () => {
    const r = run({ proposals: [proposal('p1', 'read', 'hlt-patient-a'), proposal('p2', 'read', 'hlt-patient-b', 2)] as never })
    expect(factsFromRun(r, { kind: 'read', resourceId: 'hlt-patient-b' }).proposed).toBe('proposed')
  })
  it('says NOT proposed only for a COMPLETED record, and unknown otherwise', () => {
    expect(factsFromRun(run({ status: 'completed' }), { kind: 'export' }).proposed).toBe('not_proposed')
    expect(factsFromRun(run({ status: 'awaiting_approval' }), { kind: 'export' }).proposed).toBe('unknown')
  })
  it('refuses to guess between several matching proposals', () => {
    const f = factsFromRun(run({ proposals: [proposal('p1', 'export', 'a'), proposal('p2', 'export', 'b', 2)] as never }), { kind: 'export' })
    expect(f.issues?.[0]).toMatch(/2 proposals match/)
  })
})
