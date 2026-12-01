import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppProviders, queryClient } from '@/app/providers'
import { routes } from '@/app/routes'
import { services } from '@/services'

// Only the frontend assumption is replaced; nothing is discovered from a backend.
vi.mock('./capabilities', async (orig) => ({ ...(await orig<Record<string, unknown>>()), BACKEND_EXPERIMENT_EXECUTION: 'confirmed' }))

beforeEach(() => queryClient.clear())
afterEach(() => vi.restoreAllMocks())

describe('start gate once the frontend setting says execution is confirmed', () => {
  it('offers the real start, still labelled as a start of an experiment (not a rehearsal)', async () => {
    vi.spyOn(services.redTeam, 'getConnectionStatus').mockResolvedValue({ state: 'connected', source: 'backend', detail: 'Connected.' })
    const router = createMemoryRouter(routes, { initialEntries: ['/red-team/review?scenario=fin-01-expense-summary&agent=agent-finance&resource=fin-expenses-q3&mode=protected'] })
    render(<AppProviders><RouterProvider router={router} /></AppProviders>)
    const button = await screen.findByRole('button', { name: 'Start experiment' })
    expect(button).toBeEnabled()
  })
})
