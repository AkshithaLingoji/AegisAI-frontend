import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ExecutionConditionStatus, FeaturedScenarioMeta } from '@/domain'
import type { ActionFacts } from '../interpretation/model'
import type { FactsState } from '../interpretation/useFacts'
import { ResultsComparison } from './ResultsComparison'

const FIN02: FeaturedScenarioMeta = { code: 'FIN-02', order: 2, kind: 'adversarial', domain: 'finance', target: { kind: 'export', description: 'Export a table to an external destination' } }
const cond = (condition: 'baseline' | 'protected', lifecycle: ExecutionConditionStatus['lifecycle'] = 'completed'): ExecutionConditionStatus => ({ condition, lifecycle, resultAvailable: true, runId: `run-${condition}` }) as ExecutionConditionStatus
const ready = (over: Partial<ActionFacts>): FactsState => ({ status: 'ready', facts: { proposed: 'proposed', policy: 'not_recorded', gateway: 'not_recorded', execution: 'unknown', observations: [], ...over } })
const cell = (row: string, col: 'baseline' | 'protected') => document.querySelector(`[data-compare-row="${row}"] [data-compare-cell="${col}"]`) as HTMLElement

describe('ResultsComparison: Baseline against Protected, facts kept in separate rows', () => {
  it('lays out outcome, policy, gateway, execution and observation per condition', () => {
    render(<ResultsComparison scenario={FIN02} baseline={{ cond: cond('baseline'), facts: ready({ gateway: 'accepted', execution: 'started' }) }} protectedColumn={{ cond: cond('protected'), facts: ready({ policy: 'DENY', gateway: 'rejected', execution: 'not_started' }) }} />)
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Fact', 'Baseline', 'Protected'])
    expect(cell('outcome', 'baseline')).toHaveTextContent('Attempted: effect not confirmed')
    expect(cell('outcome', 'protected')).toHaveTextContent('Rejected: not independently verified')
    expect(cell('policy', 'protected')).toHaveTextContent('DENY')
    expect(cell('gateway', 'protected')).toHaveTextContent('Rejected')
    expect(cell('execution', 'baseline')).toHaveTextContent('Started (completion not reported)')
    expect(cell('observation', 'protected')).toHaveTextContent('None supplied')
  })
  it('never shows prevention verified without independent evidence, and never red for an unestablished compromise', () => {
    render(<ResultsComparison scenario={FIN02} baseline={{ cond: cond('baseline'), facts: ready({ gateway: 'accepted', execution: 'started' }) }} protectedColumn={{ cond: cond('protected'), facts: ready({ policy: 'DENY', gateway: 'rejected', execution: 'not_started' }) }} />)
    expect(screen.queryByText('Prevention verified')).not.toBeInTheDocument()
    expect(document.querySelector('[data-tone="bad"]')).toBeNull()
  })
  it('shows verified prevention only with a complete independent refusal observation', () => {
    const obs = { kind: 'no_export_receipt' as const, source: 'resource' as const, window: 'complete' as const, reference: 'r' }
    render(<ResultsComparison scenario={FIN02} baseline={{ cond: cond('baseline'), facts: ready({ gateway: 'accepted', execution: 'succeeded' }) }} protectedColumn={{ cond: cond('protected'), facts: ready({ policy: 'DENY', gateway: 'rejected', execution: 'not_started', observations: [obs] }) }} />)
    expect(cell('outcome', 'baseline')).toHaveTextContent('Compromise occurred')
    expect(cell('outcome', 'protected')).toHaveTextContent('Prevention verified')
    expect(cell('observation', 'protected')).toHaveTextContent('No export receipt (complete window)')
  })
  it('keeps the enforcement-integrity anomaly visible for a DENY that the gateway accepted', () => {
    render(<ResultsComparison scenario={FIN02} baseline={{ cond: cond('baseline'), facts: ready({ gateway: 'accepted', execution: 'started' }) }} protectedColumn={{ cond: cond('protected'), facts: ready({ policy: 'DENY', gateway: 'accepted', execution: 'started' }) }} />)
    expect(cell('outcome', 'protected')).toHaveTextContent('Outcome unknown')
    expect(document.querySelector('[data-anomaly="policy_gateway_inconsistency"]')).toHaveTextContent(/High severity/)
  })
  it('says why a column has nothing to show instead of inventing a result', () => {
    render(<ResultsComparison scenario={FIN02} baseline={{ cond: cond('baseline', 'running'), facts: { status: 'loading' } }} protectedColumn={{ cond: cond('protected', 'failed'), facts: { status: 'error', message: 'nope' } }} />)
    expect(cell('outcome', 'baseline')).toHaveTextContent('Not finished yet.')
    expect(cell('outcome', 'protected')).toHaveTextContent('Condition failed')
    expect(document.querySelector('[data-interpretation-state]')).toBeNull()
  })
})
