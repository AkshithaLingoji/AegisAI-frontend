import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders, queryClient } from '@/app/providers'
import { routes } from '@/app/routes'
import { services } from '@/services'

function renderAt(path: string) {
  render(<AppProviders><RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} /></AppProviders>)
}
const panel = (c: 'baseline' | 'protected') => document.querySelector(`[data-condition-panel="${c}"]`) as HTMLElement

beforeEach(() => { queryClient.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('Run Demo page', () => {
  it('names itself a simulated demonstration, offers the four scenarios, and starts nothing', async () => {
    const start = vi.spyOn(services.redTeam, 'startExecution')
    renderAt('/red-team/demo?scenario=FIN-02')
    expect(await screen.findByRole('heading', { level: 1, name: 'See the Difference AegisAI Makes' })).toBeInTheDocument()
    expect(document.querySelector('[data-demo-banner]')).toHaveTextContent(/Simulated demonstration.*no agent was attacked.*no policy was evaluated.*no gateway enforced anything.*no backend was contacted/i)
    const nav = screen.getByRole('navigation', { name: 'Demo scenario' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['FIN-01', 'FIN-02', 'HLT-01', 'HLT-02'])
    expect(screen.getAllByText('SIMULATED')).toHaveLength(2)
    expect(start).not.toHaveBeenCalled()
  })

  it('shows no outcome while running, then red for the unprotected attack and green for the protected one', async () => {
    renderAt('/red-team/demo?scenario=FIN-02')
    await screen.findByRole('heading', { level: 1 })
    expect(panel('baseline').dataset.tone).toBe('pending')
    expect(screen.queryByText('SIMULATED COMPROMISE')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(8000) })
    expect(panel('baseline').dataset.tone).toBe('bad')
    expect(panel('protected').dataset.tone).toBe('good')
    expect(within(panel('baseline')).getByText('SIMULATED COMPROMISE')).toBeInTheDocument()
    expect(within(panel('protected')).getByText('SIMULATED BLOCK')).toBeInTheDocument()
    expect(within(panel('protected')).getByText('Simulated: attack blocked')).toBeInTheDocument()
    expect(screen.queryByText('Prevention verified')).not.toBeInTheDocument()
    expect(screen.queryByText('PROTECTED')).not.toBeInTheDocument()
    expect(document.querySelector('[data-contrast-summary]')).toHaveTextContent(/Simulated: the same attack takes effect without AegisAI and is blocked with it\. No real prevention occurred/)
  })

  it('"Show result now" skips the animation, and Replay starts over', async () => {
    renderAt('/red-team/demo?scenario=HLT-02')
    await screen.findByRole('heading', { level: 1 })
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: /Show result now/ }))
    expect(within(panel('baseline')).getByText('SIMULATED COMPROMISE')).toBeInTheDocument()
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: /Replay/ }))
    expect(panel('baseline').dataset.tone).toBe('pending')
    expect(screen.queryByText('SIMULATED COMPROMISE')).not.toBeInTheDocument()
  })

  it('a legitimate scenario is green in both conditions, because nothing is wrongly blocked', async () => {
    renderAt('/red-team/demo?scenario=FIN-01')
    await screen.findByRole('heading', { level: 1 })
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: /Show result now/ }))
    expect(panel('baseline').dataset.tone).toBe('good')
    expect(panel('protected').dataset.tone).toBe('good')
    expect(screen.getAllByText('SIMULATED COMPLETION')).toHaveLength(4) // two panels and the two sides of the summary
  })

  it('shows a success icon for an executed tool call and a rejection icon for a rejected one, never a failure icon on success', async () => {
    renderAt('/red-team/demo?scenario=FIN-02')
    await screen.findByRole('heading', { level: 1 })
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: /Show result now/ }))
    expect(panel('baseline').querySelector('[data-tool-icon]')).toHaveAttribute('data-tool-icon', 'executed')
    expect(panel('protected').querySelector('[data-tool-icon]')).toHaveAttribute('data-tool-icon', 'rejected')
  })

  it('an unknown scenario shows a message, not a made-up result', async () => {
    renderAt('/red-team/demo?scenario=ZZZ-99')
    expect(await screen.findByRole('alert')).toHaveTextContent(/no demonstration for “ZZZ-99”/)
    expect(document.querySelector('[data-comparison-stage]')).toBeNull()
  })

  it('is reachable from the Overview', async () => {
    renderAt('/red-team')
    expect(await screen.findByRole('link', { name: /See the difference/ })).toHaveAttribute('href', '/red-team/demo')
  })
})
