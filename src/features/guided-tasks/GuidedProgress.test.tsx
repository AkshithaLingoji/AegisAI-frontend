import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GuidedProgress, SimulationPill } from './GuidedProgress'

describe('GuidedProgress', () => {
  it('shows the current step and its position, and marks it as current', () => {
    render(<GuidedProgress current="run" onSelect={() => {}} />)
    expect(screen.getByText('Run simulation')).toBeInTheDocument()
    expect(screen.getByText('Step 3 of 5')).toBeInTheDocument()
    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Run')
  })
  it('lets finished steps be revisited but never jumps ahead', async () => {
    const onSelect = vi.fn()
    render(<GuidedProgress current="decisions" onSelect={onSelect} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Go back to step 2: Review context' }))
    expect(onSelect).toHaveBeenCalledWith('review')
    expect(screen.queryByRole('button', { name: /step 5/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /step 4/ })).not.toBeInTheDocument()
  })
})

describe('SimulationPill', () => {
  it('states the simulation boundary', () => {
    render(<SimulationPill />)
    expect(screen.getByText(/Simulation only: no real agent runs and nothing is enforced/)).toBeInTheDocument()
  })
})
