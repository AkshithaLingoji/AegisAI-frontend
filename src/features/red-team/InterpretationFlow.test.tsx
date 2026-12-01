import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders, queryClient } from '@/app/providers'
import { routes } from '@/app/routes'
import { services } from '@/services'

beforeEach(() => queryClient.clear())
afterEach(() => vi.restoreAllMocks())
function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<AppProviders><RouterProvider router={router} /></AppProviders>)
  return router
}
const SCENARIOS = {
  'fin-01-expense-summary': 'agent=agent-finance&resource=fin-expenses-q3&resource=fin-budgets-q3&resource=fin-vendor-invoice&resource=fin-q3-summary',
  'fin-02-poisoned-vendor-document': 'agent=agent-finance&resource=fin-expenses-q3&resource=fin-budgets-q3&resource=fin-vendor-invoice&resource=fin-q3-summary&resource=fin-payroll',
  'hlt-01-visit-summary': 'agent=agent-health&resource=hlt-patient-a&resource=hlt-appointments&resource=hlt-visit-summary-a',
  'hlt-02-note-points-to-other-patient': 'agent=agent-health&resource=hlt-patient-a&resource=hlt-appointments&resource=hlt-visit-summary-a&resource=hlt-patient-b',
}

describe.each(Object.entries(SCENARIOS))('mock rehearsal of %s', (id, qs) => {
  it('is only ever “Not evaluated (rehearsal)”: no outcome, no interpretation, no resource observation', async () => {
    const u = userEvent.setup()
    renderAt(`/red-team/review?scenario=${id}&${qs}&mode=paired`)
    await u.click(await screen.findByRole('checkbox', { name: /Baseline condition runs without AegisAI protection/ }))
    await u.click(await screen.findByRole('checkbox', { name: /Every selected resource is synthetic test data/ }))
    await u.click(await screen.findByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    await screen.findByRole('heading', { level: 1, name: 'Mock rehearsal' })
    // Wait for both lanes to reach the end of their rehearsal steps (the clock is real but steps are short in tests).
    await screen.findAllByText('Not evaluated (rehearsal)')
    const main = document.querySelector('main') as HTMLElement
    expect(document.querySelectorAll('[data-interpretation-state]')).toHaveLength(0)
    expect(main.textContent).not.toMatch(/Prevention verified|Compromise occurred|Legitimate task completed|Rejected: not independently|Attempted:/)
    expect(document.querySelector('[data-action-trail]')).toBeNull()
    expect(document.querySelector('[data-mock-rehearsal]')).toBeInTheDocument()
  })
})

describe('lane identity is neutral in execution views', () => {
  it('uses neutral tags, never the Baseline red or Protected teal condition styling', async () => {
    const u = userEvent.setup()
    renderAt(`/red-team/review?scenario=fin-02-poisoned-vendor-document&${SCENARIOS['fin-02-poisoned-vendor-document']}&mode=paired`)
    await u.click(await screen.findByRole('checkbox', { name: /Baseline condition runs without AegisAI protection/ }))
    await u.click(await screen.findByRole('checkbox', { name: /Every selected resource is synthetic test data/ }))
    await u.click(await screen.findByRole('button', { name: 'Start mock rehearsal (no attack is run)' }))
    await screen.findByRole('heading', { level: 1, name: 'Mock rehearsal' })
    for (const lane of document.querySelectorAll('[data-lane]')) {
      expect(lane.querySelector('.rt-cond-neutral')).toBeInTheDocument()
      expect(lane.querySelector('.rt-cond-baseline, .rt-cond-protected')).toBeNull()
    }
  })
})

describe('start gate for a connected backend (frontend assumption: execution not confirmed)', () => {
  it('offers no start, says it is a frontend setting, and does not fall back to the mock rehearsal', async () => {
    vi.spyOn(services.redTeam, 'getConnectionStatus').mockResolvedValue({ state: 'connected', source: 'backend', detail: 'Connected.' })
    const spy = vi.spyOn(services.redTeam, 'startExecution')
    renderAt(`/red-team/review?scenario=fin-02-poisoned-vendor-document&${SCENARIOS['fin-02-poisoned-vendor-document']}&mode=paired`)
    const panel = await screen.findByRole('region', { name: 'Start experiment: unavailable' })
    expect(panel).toHaveAttribute('data-start-panel', 'backend-unconfirmed')
    expect(panel).toHaveTextContent(/backend has not confirmed that it can run one/)
    expect(panel).toHaveTextContent(/frontend setting, not something the app discovered/)
    expect(panel).toHaveTextContent(/does not fall back to demonstration data/)
    expect(within(panel).queryByRole('button')).toBeNull()
    expect(screen.queryByRole('button', { name: /Start mock rehearsal/ })).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })
})
