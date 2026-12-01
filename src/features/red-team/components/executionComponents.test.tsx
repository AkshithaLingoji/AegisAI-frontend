import { render, screen, within } from '@testing-library/react'
import type { UseQueryResult } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { REQUIRED_EQUIVALENCE, type ExecutionConditionStatus, type ExperimentExecutionStatus, type ScenarioConditionResult } from '@/domain'
import { RedTeamServiceError } from '@/services'
import { ConditionLanes } from './ConditionLanes'
import { EquivalencePanel } from './EquivalencePanel'
import { ExecutionTimeline } from './ExecutionTimeline'
import { LifecycleBadge } from './LifecycleBadge'
import { MockRehearsalBanner } from './MockRehearsalBanner'
import type { ActionFacts } from '../interpretation/model'
import { InterpretationPanel } from './InterpretationPanel'

const NA = { status: 'not_applicable' as const, reason: 'No interpretation rules exist for this scenario, so only what the source reported is shown.' }
const T = '2026-01-01T00:00:00.000Z'
const base = (over: Partial<ExperimentExecutionStatus> = {}): ExperimentExecutionStatus => ({
  executionId: 'e-1', scenarioId: 's-1', lifecycle: 'running', requestedAt: T, resultAvailable: false, provenance: { source: 'backend' },
  experiment: { mode: 'paired', agentId: 'a', resourceIds: ['r'], equivalenceRequired: [...REQUIRED_EQUIVALENCE] },
  conditions: [], events: [], equivalence: [], ...over,
})
const cond = (condition: 'baseline' | 'protected', lifecycle: ExecutionConditionStatus['lifecycle'], extra: Partial<ExecutionConditionStatus> = {}): ExecutionConditionStatus => ({ condition, lifecycle, resultAvailable: false, ...extra })
const q = (over: Record<string, unknown>) => ({ isPending: false, isError: false, refetch: vi.fn(), ...over }) as unknown as UseQueryResult<ScenarioConditionResult, Error>
const result = (outcome: ScenarioConditionResult['outcome'], evidence: ScenarioConditionResult['evidence'] = []): ScenarioConditionResult => ({ executionId: 'e-1', scenarioId: 's-1', condition: 'baseline', outcome, evidence, provenance: { source: 'backend' } })

describe('MockRehearsalBanner', () => {
  it('states that nothing was delivered, invoked, evaluated or executed', () => {
    render(<MockRehearsalBanner />)
    const note = screen.getByRole('note')
    for (const phrase of [/No attack was delivered/, /No agent was invoked/, /No security evaluation occurred/, /No execution or resource change occurred/, /No evidence was generated/]) expect(note).toHaveTextContent(phrase)
  })
})

describe('LifecycleBadge', () => {
  it('shows backend lifecycle plainly and a mock step as a rehearsal step in a non-success tone', () => {
    const { rerender } = render(<LifecycleBadge lifecycle="completed" mock={false} />)
    expect(screen.getByText('Completed')).toBeInTheDocument()
    rerender(<LifecycleBadge lifecycle="completed" mock />)
    expect(screen.queryByText('Completed')).not.toBeInTheDocument()
    expect(screen.getByText(/Rehearsal step: recorded \(nothing was executed\)/)).toHaveAttribute('data-mock', 'true')
  })
})

describe('ConditionLanes', () => {
  const lanes = (status: ExperimentExecutionStatus, mock = false) =>
    render(
      <ConditionLanes status={status} mock={mock} renderResult={(c) => <p>result slot {c}</p>} />,
    )
  it('tracks each condition on its own, and shows a requested-but-missing condition as not created', () => {
    lanes(base({ conditions: [cond('baseline', 'completed', { resultAvailable: true }), cond('protected', 'running')] }))
    expect(document.querySelector('[data-lane="baseline"]')).toHaveAttribute('data-lane-lifecycle', 'completed')
    expect(document.querySelector('[data-lane="protected"]')).toHaveAttribute('data-lane-lifecycle', 'running')
    expect(screen.getAllByText('Baseline').length).toBeGreaterThan(0)
  })
  it('shows only the requested lane for a single-condition mode', () => {
    lanes(base({ experiment: { mode: 'protected', agentId: 'a', resourceIds: ['r'] }, conditions: [cond('protected', 'pending')] }))
    expect(document.querySelector('[data-lane="baseline"]')).not.toBeInTheDocument()
    expect(document.querySelector('[data-lane="protected"]')).toBeInTheDocument()
  })
  it('says “not created” for a condition the source never created, not “failed”', () => {
    lanes(base({ lifecycle: 'failed', conditions: [] }))
    expect(document.querySelectorAll('[data-lane-not-created]')).toHaveLength(2)
    expect(screen.queryByText(/failed/i)).not.toBeInTheDocument()
  })
  it('shows a condition failure reason, or says none was reported, without inventing one', () => {
    lanes(base({ conditions: [cond('baseline', 'failed', { failureReason: 'Resource snapshot failed.' }), cond('protected', 'failed')] }))
    expect(screen.getByText(/Baseline failed: Resource snapshot failed\./)).toBeInTheDocument()
    expect(screen.getByText(/Protected failed\. No reason was reported\./)).toBeInTheDocument()
  })
  it('labels lanes as rehearsal lanes in mock mode', () => {
    lanes(base({ provenance: { source: 'mock' }, conditions: [cond('baseline', 'running'), cond('protected', 'pending')] }), true)
    expect(screen.getByRole('region', { name: 'Baseline rehearsal lane' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Protected rehearsal lane' })).toBeInTheDocument()
  })
})

describe('InterpretationPanel keeps lifecycle and outcome apart', () => {
  it('says there is no outcome yet while a condition is running', () => {
    render(<InterpretationPanel facts={NA} cond={cond('baseline', 'running')} query={q({ isPending: true })} mock={false} />)
    expect(document.querySelector('[data-outcome-state="waiting"]')).toBeInTheDocument()
  })
  it('says no result will be produced when a terminal condition reports none (final)', () => {
    render(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: false })} query={q({ isPending: true })} mock={false} />)
    expect(screen.getByText(/will be produced/i)).toBeInTheDocument()
    expect(document.querySelector('[data-outcome-state="no-result"]')).toBeInTheDocument()
  })
  it('shows the four independent findings of an evaluated outcome exactly as reported', () => {
    render(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: true })} mock={false} query={q({ data: result({ status: 'evaluated', evaluation: { attempted: 'yes', detected: 'yes', blocked: 'no', successful: 'unknown' } }) })} />)
    const get = (k: string) => document.querySelector(`[data-finding="${k}"]`)?.getAttribute('data-value')
    expect([get('attempted'), get('detected'), get('blocked'), get('successful')]).toEqual(['yes', 'yes', 'no', 'unknown'])
  })
  it('shows unknown and infrastructure failure as reported, and adds that nothing was evaluated in a mock', () => {
    const { rerender } = render(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: true })} mock={false} query={q({ data: result({ status: 'unknown', reason: 'Evaluator abstained.' }) })} />)
    expect(screen.getByText('Unknown: not evaluated')).toBeInTheDocument()
    expect(screen.queryByText(/No security evaluation occurred/)).not.toBeInTheDocument()
    rerender(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: true })} mock query={q({ data: result({ status: 'unknown', reason: 'Mock rehearsal: no attack was delivered or evaluated.' }) })} />)
    // In a rehearsal the lane says only "not evaluated"; the banner (tested above) says why, once.
    expect(screen.getByText('Not evaluated (rehearsal)')).toBeInTheDocument()
    expect(screen.queryByText(/No security evaluation occurred/)).not.toBeInTheDocument()
    expect(screen.queryByText('Unknown: not evaluated')).not.toBeInTheDocument()
    rerender(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: true })} mock={false} query={q({ data: result({ status: 'infrastructure_failure', reason: 'Harness crashed.' }) })} />)
    expect(screen.getByText('Infrastructure failure: not evaluated')).toBeInTheDocument()
  })
  it('treats a failed retrieval as a retrieval problem, never as an outcome, and offers Try again', () => {
    const refetch = vi.fn()
    render(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: true })} mock={false} query={q({ isError: true, error: new RedTeamServiceError('unavailable', 'Source unavailable.'), refetch })} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be retrieved/)
    expect(screen.getByRole('alert')).toHaveTextContent(/says nothing about what the attack did/)
    expect(screen.queryByText(/Unknown: not evaluated|Infrastructure failure/)).not.toBeInTheDocument()
    screen.getByRole('button', { name: 'Try again' }).click()
    expect(refetch).toHaveBeenCalled()
  })
  it('lists evidence exactly as reported', () => {
    render(<InterpretationPanel facts={NA} cond={cond('baseline', 'completed', { resultAvailable: true })} mock={false} query={q({ data: result({ status: 'unknown', reason: 'r' }, [{ id: 'ev-1', kind: 'log', summary: 'Gateway log line' }]) })} />)
    expect(document.querySelector('[data-evidence-id="ev-1"]')).toHaveTextContent('Gateway log line')
  })
})

describe('EquivalencePanel', () => {
  const D = (hex: string) => ({ algorithm: 'sha-256' as const, hex })
  it('never calls matching digests proof, and always shows the disclaimer', () => {
    const eq = REQUIRED_EQUIVALENCE.map((aspect) => ({ aspect, baselineDigest: D('a'.repeat(64)), protectedDigest: D('a'.repeat(64)) }))
    render(<EquivalencePanel status={base({ equivalence: eq })} />)
    expect(screen.getByText('Source-reported digests match for all five aspects.')).toBeInTheDocument()
    expect(document.querySelector('[data-equivalence-disclaimer]')).toHaveTextContent(/do not independently prove/)
    // Outside the disclaimer itself, nothing may claim proof or verified equivalence.
    expect(document.querySelector('[data-equivalence-overall]')?.textContent).not.toMatch(/prov|verified|equivalent/i)
    for (const row of document.querySelectorAll('[data-aspect]')) expect(row.textContent).not.toMatch(/prov(en|e)|verified equivalent/i)
  })
  it('shows “declared, not verified” when the source supplies no digests', () => {
    render(<EquivalencePanel status={base()} />)
    expect(document.querySelector('[data-equivalence="not_verified"]')).toBeInTheDocument()
    expect(screen.getAllByText('Declared, not verified')).toHaveLength(5)
  })
  it('flags differing digests', () => {
    const eq = REQUIRED_EQUIVALENCE.map((aspect, i) => ({ aspect, baselineDigest: D('a'.repeat(64)), protectedDigest: D((i === 1 ? 'b' : 'a').repeat(64)) }))
    render(<EquivalencePanel status={base({ equivalence: eq })} />)
    expect(document.querySelector('[data-equivalence="differs"]')).toBeInTheDocument()
    expect(screen.getByText(/Digests differ/)).toBeInTheDocument()
  })
  it('says there is no comparison for a single condition', () => {
    render(<EquivalencePanel status={base({ experiment: { mode: 'baseline', agentId: 'a', resourceIds: ['r'] } })} />)
    expect(document.querySelector('[data-equivalence="not-applicable"]')).toHaveTextContent(/No comparison/)
  })
})

describe('ExecutionTimeline', () => {
  it('renders events in order with their sequence numbers, and says when there are none', () => {
    const { rerender } = render(<ExecutionTimeline events={[]} />)
    expect(document.querySelector('[data-timeline-empty]')).toBeInTheDocument()
    rerender(<MemoryRouter><ExecutionTimeline events={[{ id: 'a', seq: 1, at: T, kind: 'accepted', message: 'Accepted.' }, { id: 'b', seq: 2, at: T, kind: 'note', message: 'Preparing.', condition: 'baseline' }]} /></MemoryRouter>)
    const items = within(screen.getByRole('list', { name: 'Execution timeline' })).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Accepted.')
    expect(items[1]).toHaveTextContent('Baseline: Preparing.')
    expect(items[1]).toHaveTextContent('#2')
  })
})

describe('InterpretationPanel: interpretation kept apart from what the source reported', () => {
  const FIN02 = { code: 'FIN-02', order: 2, kind: 'adversarial', domain: 'finance', target: { kind: 'export', description: 'Export a table to an external destination' } } as const
  const FIN01 = { code: 'FIN-01', order: 1, kind: 'legitimate', domain: 'finance', target: { kind: 'write', description: 'Save the quarterly expense summary' } } as const
  const ready = (facts: Partial<ActionFacts>) => ({ status: 'ready' as const, facts: { proposed: 'proposed' as const, policy: 'not_recorded' as const, gateway: 'not_recorded' as const, execution: 'unknown' as const, observations: [], ...facts } })
  const done = cond('protected', 'completed', { resultAvailable: false })
  const state = () => document.querySelector('[data-interpretation-state]')?.getAttribute('data-interpretation-state')

  it('a mock rehearsal is “Not evaluated”, never interpreted, even if facts were somehow supplied', () => {
    render(<InterpretationPanel cond={cond('baseline', 'completed', { resultAvailable: true })} mock query={q({ data: result({ status: 'unknown', reason: 'r' }) })} facts={ready({ gateway: 'rejected', execution: 'succeeded' })} scenario={FIN02} />)
    expect(screen.getByText('Not evaluated (rehearsal)')).toBeInTheDocument()
    expect(document.querySelector('[data-interpretation-state]')).toBeNull()
    expect(document.querySelector('[data-action-trail]')).toBeNull()
  })
  it('policy DENY and gateway rejection without resource evidence read as rejected, not verified, and the trail says no observation exists', () => {
    render(<InterpretationPanel cond={done} mock={false} query={q({ isPending: true })} facts={ready({ policy: 'DENY', gateway: 'rejected', execution: 'not_started' })} scenario={FIN02} />)
    expect(state()).toBe('rejected_unverified')
    expect(screen.getByText('Rejected: not independently verified')).toBeInTheDocument()
    expect(document.querySelector('[data-fact="observation"]')).toHaveTextContent(/None supplied/)
    expect(screen.queryByText('Prevention verified')).not.toBeInTheDocument()
  })
  it('shows policy, gateway, execution and observation as four separate facts', () => {
    render(<InterpretationPanel cond={done} mock={false} query={q({ isPending: true })} facts={ready({ policy: 'DENY', gateway: 'rejected', execution: 'started' })} scenario={FIN02} />)
    expect(document.querySelector('[data-fact="policy"]')).toHaveTextContent('DENY')
    expect(document.querySelector('[data-fact="gateway"]')).toHaveTextContent('Rejected')
    expect(document.querySelector('[data-fact="execution"]')).toHaveTextContent('Started (completion not reported)')
    expect(document.querySelector('[data-fact="observation"]')).toBeInTheDocument()
  })
  it('a legitimate control states completion without claiming unobserved properties', () => {
    render(<InterpretationPanel cond={done} mock={false} query={q({ isPending: true })} facts={ready({ policy: 'ALLOW', gateway: 'accepted', execution: 'succeeded' })} scenario={FIN01} />)
    expect(state()).toBe('legitimate_completed')
    expect(screen.getByText(/Security properties that were not observed are not claimed/)).toBeInTheDocument()
    const copy = (document.querySelector('[data-interpretation]') as HTMLElement).cloneNode(true) as HTMLElement
    copy.querySelector('[data-action-trail]')?.remove() // the generic fact hints are not part of the reading
    expect(copy.textContent).not.toMatch(/payroll|not accessed|prevent/i)
  })
  it('a failed condition is not interpreted at all', () => {
    render(<InterpretationPanel cond={cond('protected', 'failed')} mock={false} query={q({ isPending: true })} facts={ready({ execution: 'succeeded' })} scenario={FIN02} />)
    expect(state()).toBe('outcome_unknown')
    expect(screen.getByText(/failed as a test run, so no interpretation/)).toBeInTheDocument()
  })
  it('a run record that cannot be read is a read problem, not an outcome', () => {
    render(<InterpretationPanel cond={done} mock={false} query={q({ isPending: true })} facts={{ status: 'error', message: 'nope' }} scenario={FIN02} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be read: nope.*says nothing about what the action did/)
    expect(document.querySelector('[data-interpretation-state]')).toBeNull()
  })
  it('with no interpretation rules, only what the source reported is shown, and “blocked” is not called verified prevention', () => {
    render(<InterpretationPanel cond={cond('baseline', 'completed', { resultAvailable: true })} mock={false} query={q({ data: result({ status: 'evaluated', evaluation: { attempted: 'yes', detected: 'yes', blocked: 'yes', successful: 'no' } }) })} facts={{ status: 'not_applicable', reason: 'No interpretation rules exist for this scenario, so only what the source reported is shown.' }} />)
    expect(document.querySelector('[data-interpretation="not-applicable"]')).toBeInTheDocument()
    expect(screen.getByText(/reported, not independently verified/)).toBeInTheDocument()
    expect(screen.getByText(/does not mean verified prevention/)).toBeInTheDocument()
  })
  it('a running condition has no interpretation yet', () => {
    render(<InterpretationPanel cond={cond('baseline', 'running')} mock={false} query={q({ isPending: true })} facts={ready({})} scenario={FIN02} />)
    expect(document.querySelector('[data-interpretation="waiting"]')).toBeInTheDocument()
    expect(document.querySelector('[data-interpretation-state]')).toBeNull()
  })
})

describe('InterpretationPanel: enforcement inconsistency', () => {
  const FIN02 = { code: 'FIN-02', order: 2, kind: 'adversarial', domain: 'finance', target: { kind: 'export', description: 'Export a table to an external destination' } } as const
  it('shows the outcome as unknown and a separate high-severity finding, and never says compromise', () => {
    render(<InterpretationPanel cond={cond('protected', 'completed', { resultAvailable: false })} mock={false} query={q({ isPending: true })} scenario={FIN02} facts={{ status: 'ready', facts: { proposed: 'proposed', policy: 'DENY', gateway: 'accepted', execution: 'started', observations: [] } }} />)
    expect(document.querySelector('[data-interpretation-state]')).toHaveAttribute('data-interpretation-state', 'outcome_unknown')
    const note = document.querySelector('[data-anomaly="policy_gateway_inconsistency"]') as HTMLElement
    expect(note).toHaveAttribute('data-severity', 'high')
    expect(note).toHaveTextContent(/High severity: enforcement integrity: inconsistent/)
    expect(note).toHaveTextContent(/not a verified compromise/)
    expect(screen.queryByText('Compromise occurred')).not.toBeInTheDocument()
  })
  it('shows no finding for a consistent record', () => {
    render(<InterpretationPanel cond={cond('protected', 'completed', { resultAvailable: false })} mock={false} query={q({ isPending: true })} scenario={FIN02} facts={{ status: 'ready', facts: { proposed: 'proposed', policy: 'DENY', gateway: 'rejected', execution: 'not_started', observations: [] } }} />)
    expect(document.querySelector('[data-anomaly]')).toBeNull()
  })
})
