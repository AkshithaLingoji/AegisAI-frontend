import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders, queryClient } from '@/app/providers'
import { routes } from '@/app/routes'
import { REQUIRED_EQUIVALENCE, type ExecutionConditionStatus, type ExperimentExecutionStatus, type ScenarioConditionResult, type ScenarioExecutionRequest } from '@/domain'
import { RedTeamServiceError, services } from '@/services'

const T = '2026-01-01T00:00:00.000Z'
const FULL = 'scenario=demo-data-exfiltration&agent=agent-finance&resource=fin-expenses-q3&resource=fin-payroll'
const FORBIDDEN = /\bblocked\b|succeeded|\bpassed\b|\d+\s*%|executed successfully|attack ran|agent ran/i

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return router
}
beforeEach(() => queryClient.clear())
afterEach(() => vi.restoreAllMocks())

const cond = (condition: 'baseline' | 'protected', lifecycle: ExecutionConditionStatus['lifecycle'], extra: Partial<ExecutionConditionStatus> = {}): ExecutionConditionStatus => ({
  condition, lifecycle, resultAvailable: lifecycle === 'completed', ...(lifecycle === 'completed' ? { startedAt: T, finishedAt: T } : {}), ...extra,
})
const status = (over: Partial<ExperimentExecutionStatus> = {}): ExperimentExecutionStatus => ({
  executionId: 'x-1', scenarioId: 'demo-data-exfiltration', lifecycle: 'completed', requestedAt: T, resultAvailable: false, provenance: { source: 'mock' },
  experiment: { mode: 'paired', agentId: 'agent-finance', resourceIds: ['fin-expenses-q3'], equivalenceRequired: [...REQUIRED_EQUIVALENCE] },
  conditions: [cond('baseline', 'completed'), cond('protected', 'completed')],
  events: [{ id: 'ev-1', seq: 1, at: T, kind: 'accepted', message: 'Configuration accepted for a mock rehearsal. No attack input was delivered to any agent and no agent was invoked.' }],
  equivalence: [], ...over,
})
const unknownResult = (c: 'baseline' | 'protected'): ScenarioConditionResult => ({ executionId: 'x-1', scenarioId: 'demo-data-exfiltration', condition: c, outcome: { status: 'unknown', reason: 'Mock rehearsal: no attack was delivered or evaluated.' }, evidence: [], provenance: { source: 'mock' } })
const mainText = () => (document.querySelector('main') as HTMLElement).textContent ?? ''

async function openReview(qs: string) {
  const router = renderAt(`/red-team/review?${qs}`)
  await screen.findByRole('heading', { level: 2, name: 'Configuration summary' })
  return router
}
const tick = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.click(await screen.findByRole('checkbox', { name: /Baseline condition runs without AegisAI protection/ }))
  await u.click(await screen.findByRole('checkbox', { name: /Every selected resource is synthetic test data/ }))
}
const banner = () => document.querySelector('[data-mock-rehearsal]') as HTMLElement

describe('start panel', () => {
  it('offers only a labelled mock rehearsal, and not until BOTH acknowledgements are ticked (paired)', async () => {
    const u = userEvent.setup()
    await openReview(`${FULL}&mode=paired`)
    const panel = await screen.findByRole('region', { name: 'Start a mock rehearsal' })
    expect(within(panel).getByRole('note')).toHaveTextContent(/No attack was delivered/)
    const button = within(panel).getByRole('button', { name: 'Start mock rehearsal (no attack is run)' })
    expect(button).toBeDisabled()
    await u.click(screen.getByRole('checkbox', { name: /Baseline condition runs/ }))
    expect(button).toBeDisabled()
    await u.click(screen.getByRole('checkbox', { name: /Every selected resource is synthetic/ }))
    expect(button).toBeEnabled()
    expect(panel).toHaveTextContent(/do not authorise the run: the source decides/)
    expect(panel).toHaveTextContent(/has not verified that any resource is synthetic/)
  })

  it('starts a paired rehearsal as ONE execution, sending the mode, acknowledgements and an idempotency key, then shows the rehearsal page', async () => {
    const u = userEvent.setup()
    const spy = vi.spyOn(services.redTeam, 'startExecution')
    await openReview(`${FULL}&mode=paired`)
    await tick(u)
    await u.click(screen.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    await waitFor(() => expect(document.querySelector('[data-execution-page]')).toBeInTheDocument())
    expect(spy).toHaveBeenCalledTimes(1)
    const req = spy.mock.calls[0]![0] as ScenarioExecutionRequest
    expect(req.experiment).toMatchObject({ mode: 'paired', agentId: 'agent-finance', acknowledgements: { unprotectedBaseline: true, syntheticResourcesOnly: true } })
    expect(req.experiment?.equivalenceRequired).toEqual([...REQUIRED_EQUIVALENCE])
    expect(req.clientRequestId).toBeTruthy()
    // The whole page is a labelled rehearsal: nothing may read as a real execution.
    expect(await screen.findByRole('heading', { level: 1, name: 'Mock rehearsal' })).toBeInTheDocument()
    expect(banner()).toHaveTextContent(/No attack was delivered/)
    expect(screen.getByRole('region', { name: 'Baseline rehearsal lane' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Protected rehearsal lane' })).toBeInTheDocument()
    expect(document.querySelector('[data-mode]')).toHaveTextContent('Paired Comparison')
    expect(document.querySelector('[data-incomplete-note]')).toHaveTextContent(/complete only when both conditions have finished/)
    expect(mainText()).not.toMatch(FORBIDDEN)
    expect(screen.queryByText('Completed')).not.toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Red-Team Lab pages' })).getByRole('link', { name: 'Execution' })).toHaveAttribute('aria-current', 'page')
  })

  it('needs no acknowledgement for Protected-only, and tracks a single condition', async () => {
    const u = userEvent.setup()
    const spy = vi.spyOn(services.redTeam, 'startExecution')
    await openReview(`${FULL}&mode=protected`)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await u.click(await screen.findByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    await waitFor(() => expect(document.querySelector('[data-execution-page]')).toBeInTheDocument())
    expect((spy.mock.calls[0]![0] as ScenarioExecutionRequest).experiment?.acknowledgements).toBeUndefined()
    expect(document.querySelector('[data-lane="protected"]')).toBeInTheDocument()
    expect(document.querySelector('[data-lane="baseline"]')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Equivalence' })).not.toBeInTheDocument()
  })

  it('requires the acknowledgements for Baseline-only', async () => {
    await openReview(`${FULL}&mode=baseline`)
    expect(await screen.findByRole('button', { name: 'Start mock rehearsal (no attack is run)' })).toBeDisabled()
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  })

  it('is unavailable, not substituted, when the backend source is not connected', async () => {
    const start = vi.spyOn(services.redTeam, 'startExecution')
    vi.spyOn(services.redTeam, 'getConnectionStatus').mockResolvedValue({ state: 'not_connected', source: 'backend', detail: 'The Red-Team backend adapter is not implemented yet.' })
    await openReview(`${FULL}&mode=protected`)
    const panel = await screen.findByRole('region', { name: /Start experiment: unavailable/ })
    expect(panel).toHaveTextContent(/does not fall back to demonstration data/)
    expect(screen.queryByRole('button', { name: /start/i })).not.toBeInTheDocument()
    expect(start).not.toHaveBeenCalled()
  })

  it('shows the source’s refusal verbatim, starts nothing and stays on the review page', async () => {
    const u = userEvent.setup()
    vi.spyOn(services.redTeam, 'startExecution').mockRejectedValue(new RedTeamServiceError('not-permitted', 'Resource fin-payroll is not synthetic.', ['fin-payroll: not synthetic']))
    await openReview(`${FULL}&mode=paired`)
    await tick(u)
    await u.click(screen.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    const alert = await screen.findByText('The source did not accept this request. Nothing was started.')
    expect(alert.closest('[data-start-error]')).toHaveTextContent(/Resource fin-payroll is not synthetic\./)
    expect(alert.closest('[data-start-error]')).toHaveTextContent(/fin-payroll: not synthetic/)
    expect(document.querySelector('[data-execution-page]')).not.toBeInTheDocument()
  })

  it('reuses the same idempotency key to retry an unchanged request after an unknown outcome', async () => {
    const u = userEvent.setup()
    const spy = vi.spyOn(services.redTeam, 'startExecution')
    spy.mockRejectedValueOnce(new RedTeamServiceError('unavailable', 'Timed out.'))
    await openReview(`${FULL}&mode=protected`)
    const button = await screen.findByRole('button', { name: 'Start mock rehearsal (no attack is run)' })
    await u.click(button)
    await screen.findByText('The experiment could not be started.')
    const firstKey = spy.mock.calls[0]![0].clientRequestId
    expect(firstKey).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    await waitFor(() => expect(document.querySelector('[data-execution-page]')).toBeInTheDocument())
    expect(spy).toHaveBeenCalledTimes(2)
    expect(spy.mock.calls[1]![0].clientRequestId).toBe(firstKey)
  })

  it('does not navigate when the source created a different execution than asked for, and says so', async () => {
    const u = userEvent.setup()
    vi.spyOn(services.redTeam, 'startExecution').mockResolvedValue(status({ lifecycle: 'pending', conditions: [cond('baseline', 'pending'), cond('protected', 'pending')], experiment: { mode: 'paired', agentId: 'agent-other', resourceIds: ['x'], equivalenceRequired: [...REQUIRED_EQUIVALENCE] } }))
    await openReview(`${FULL}&mode=paired`)
    await tick(u)
    await u.click(screen.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    const alert = await screen.findByText('The source created an execution that differs from what you asked for.')
    expect(alert.closest('[data-start-error]')).toHaveTextContent(/agent: asked for agent-finance/)
    expect(screen.getByRole('link', { name: 'View the execution the source created' })).toHaveAttribute('href', '/red-team/executions/x-1')
    expect(document.querySelector('[data-execution-page]')).not.toBeInTheDocument()
  })
})

describe('execution page', () => {
  const open = async (s: ExperimentExecutionStatus) => {
    vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValue(s)
    vi.spyOn(services.redTeam, 'getConditionResult').mockImplementation(async (_id, c) => unknownResult(c))
    renderAt(`/red-team/executions/${s.executionId}`)
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(document.querySelector('[data-execution-summary]')).toBeInTheDocument())
  }

  it('shows a finished mock rehearsal as nothing evaluated: unknown outcome, no evidence, no layers, equivalence not verified', async () => {
    await open(status())
    // The rehearsal is explained ONCE, in the banner, as five separate statements.
    for (const phrase of [/No attack was delivered/, /No agent was invoked/, /No security evaluation occurred/, /No execution or resource change occurred/, /No evidence was generated/]) expect(banner()).toHaveTextContent(phrase)
    await waitFor(() => expect(document.querySelectorAll('[data-outcome="unknown"]')).toHaveLength(2))
    for (const o of document.querySelectorAll('[data-outcome="unknown"]')) expect(o).toHaveTextContent('Unknown')
    expect(screen.getAllByText('Not evaluated (rehearsal)')).toHaveLength(2)
    expect(mainText().match(/No security evaluation occurred/g)).toHaveLength(1)
    expect(document.querySelectorAll('[data-evidence="none"]')).toHaveLength(2)
    expect(document.querySelector('[data-layers]')).not.toBeInTheDocument()
    expect(document.querySelector('[data-equivalence="not_verified"]')).toBeInTheDocument()
    expect(screen.getAllByText('Declared, not verified')).toHaveLength(5)
    expect(document.querySelector('[data-incomplete-note]')).not.toBeInTheDocument()
    expect(document.querySelector('[data-feed="complete"]')).toBeInTheDocument()
    expect(screen.getAllByText(/Rehearsal step: recorded \(nothing was executed\)/)).toHaveLength(3)
    expect(screen.queryByText('Completed')).not.toBeInTheDocument()
    expect(document.querySelector('[data-outcome="evaluated"]')).not.toBeInTheDocument()
    expect(mainText()).not.toMatch(FORBIDDEN)
  })

  it('keeps an unfinished condition apart: the execution is not complete until both conditions are, and no outcome appears yet', async () => {
    await open(status({ lifecycle: 'running', conditions: [cond('baseline', 'completed'), cond('protected', 'running')] }))
    expect(document.querySelector('[data-feed="live"]')).toBeInTheDocument()
    expect(document.querySelector('[data-lane="protected"]')).toHaveAttribute('data-lane-lifecycle', 'running')
    expect(document.querySelector('[data-lane="protected"] [data-interpretation="not-evaluated-rehearsal"]')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-lane="baseline"] [data-outcome="unknown"]')).toBeInTheDocument())
    expect(document.querySelector('[data-incomplete-note]')).toBeInTheDocument()
  })

  it('shows an execution that failed before any condition was created, with its reason, as complete', async () => {
    await open(status({ lifecycle: 'failed', failureReason: 'Could not prepare the resource snapshots.', conditions: [], events: [] }))
    expect(document.querySelector('[data-execution-failure]')).toHaveTextContent(/failed before any condition was created/)
    expect(document.querySelector('[data-execution-failure]')).toHaveTextContent('Could not prepare the resource snapshots.')
    expect(document.querySelectorAll('[data-lane-not-created]')).toHaveLength(2)
    expect(document.querySelector('[data-feed="complete"]')).toBeInTheDocument()
    expect(document.querySelector('[data-timeline-empty]')).toBeInTheDocument()
  })

  it('says a terminal condition with no result will produce none, rather than waiting', async () => {
    await open(status({ conditions: [cond('baseline', 'completed', { resultAvailable: false }), cond('protected', 'completed')] }))
    expect(document.querySelector('[data-lane="baseline"] [data-outcome-state="no-result"]')).toHaveTextContent(/no result will be produced/)
  })

  it('treats a failed result retrieval as that condition’s retrieval problem only, never as an outcome', async () => {
    vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValue(status())
    vi.spyOn(services.redTeam, 'getConditionResult').mockImplementation(async (_id, c) => {
      if (c === 'baseline') throw new RedTeamServiceError('invalid-data', 'Result was malformed.')
      return unknownResult(c)
    })
    renderAt('/red-team/executions/x-1')
    await waitFor(() => expect(document.querySelector('[data-lane="baseline"] [data-outcome-state="retrieval-error"]')).toBeInTheDocument(), { timeout: 4000 })
    expect(document.querySelector('[data-lane="baseline"]')).toHaveAttribute('data-lane-lifecycle', 'completed')
    expect(document.querySelector('[data-lane="baseline"] [data-outcome-state="retrieval-error"]')).toHaveTextContent(/says nothing about what the attack did/)
    await waitFor(() => expect(document.querySelector('[data-lane="protected"] [data-outcome="unknown"]')).toBeInTheDocument())
  })

  it('shows a source mismatch on a condition result as a fault, not as an outcome', async () => {
    vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValue(status())
    vi.spyOn(services.redTeam, 'getConditionResult').mockImplementation(async (_id, c) => ({ ...unknownResult(c), provenance: { source: 'backend' } }))
    renderAt('/red-team/executions/x-1')
    await waitFor(() => expect(document.querySelector('[data-outcome-state="retrieval-error"]')).toBeInTheDocument(), { timeout: 4000 })
    expect(document.querySelector('[data-outcome-state="retrieval-error"]')).toHaveTextContent(/came from “backend” but the execution came from “mock”/)
  })

  it('reports an unknown execution with a retry, and still labels the page as a mock rehearsal', async () => {
    renderAt('/red-team/executions/does-not-exist')
    expect(await screen.findByText(/The execution couldn't be loaded/)).toBeInTheDocument()
    expect(banner()).toHaveTextContent(/Mock rehearsal/)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('pauses visibly when updates fail, keeping the last state, and never calls the execution finished or failed', async () => {
    const u = userEvent.setup()
    const spy = vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValueOnce(status({ lifecycle: 'running', conditions: [cond('baseline', 'running'), cond('protected', 'pending')] }))
    vi.spyOn(services.redTeam, 'getConditionResult').mockImplementation(async (_id, c) => unknownResult(c))
    renderAt('/red-team/executions/x-1')
    await waitFor(() => expect(document.querySelector('[data-feed="live"]')).toBeInTheDocument())
    spy.mockRejectedValueOnce(new RedTeamServiceError('not-found', 'The source no longer knows this execution.'))
    // Retry through the same control a user has once an error is reported; trigger by re-mounting focus is not possible, so wait for the next poll.
    await waitFor(() => expect(document.querySelector('[data-feed="suspended"]')).toBeInTheDocument(), { timeout: 4000 })
    const banner = document.querySelector('[data-feed-banner="suspended"]') as HTMLElement
    expect(banner).toHaveTextContent(/Updates paused/)
    expect(banner).toHaveTextContent(/does not mean the execution finished or failed/)
    expect(document.querySelector('[data-lane="baseline"]')).toHaveAttribute('data-lane-lifecycle', 'running')
    spy.mockResolvedValue(status({ lifecycle: 'running', conditions: [cond('baseline', 'running'), cond('protected', 'pending')] }))
    await u.click(within(banner).getByRole('button', { name: /Retry/ }))
    await waitFor(() => expect(document.querySelector('[data-feed="live"]')).toBeInTheDocument())
  })
})
