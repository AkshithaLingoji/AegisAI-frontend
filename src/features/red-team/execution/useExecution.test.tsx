import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REQUIRED_EQUIVALENCE, type ExperimentExecutionStatus } from '@/domain'
import { NotConnectedError, RedTeamServiceError, services } from '@/services'
import { BACKOFF_MS, POLL_MS, isTransient, nextPollDelay, useExecutionFeed } from './useExecution'

const T = '2026-01-01T00:00:00.000Z'
const st = (over: Partial<ExperimentExecutionStatus> = {}): ExperimentExecutionStatus => ({
  executionId: 'e-1', scenarioId: 's-1', lifecycle: 'running', requestedAt: T, resultAvailable: false, provenance: { source: 'mock' },
  experiment: { mode: 'paired', agentId: 'a', resourceIds: ['r'], equivalenceRequired: [...REQUIRED_EQUIVALENCE] },
  conditions: [{ condition: 'baseline', lifecycle: 'running', resultAvailable: false }, { condition: 'protected', lifecycle: 'pending', resultAvailable: false }],
  events: [], equivalence: [], ...over,
})
const done = () => st({ lifecycle: 'completed', conditions: [{ condition: 'baseline', lifecycle: 'completed', resultAvailable: true, finishedAt: T }, { condition: 'protected', lifecycle: 'completed', resultAvailable: true, finishedAt: T }] })

const setup = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => useExecutionFeed('e-1'), { wrapper })
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('poll timing', () => {
  it('polls every 1.5 s when healthy and backs off, capped, after consecutive transient failures', () => {
    expect(POLL_MS).toBe(1500)
    expect([0, 1, 2, 3, 4, 9].map(nextPollDelay)).toEqual([1500, 1500, 3000, 6000, 10000, 10000])
    expect(BACKOFF_MS.at(-1)).toBe(10000)
  })
  it('only `unavailable` counts as transient', () => {
    expect(isTransient(new RedTeamServiceError('unavailable', 'x'))).toBe(true)
    for (const c of ['not-found', 'invalid-data', 'not-available'] as const) expect(isTransient(new RedTeamServiceError(c, 'x'))).toBe(false)
    expect(isTransient(new NotConnectedError('x'))).toBe(false)
  })
})

describe('execution feed', () => {
  it('is live while running and complete only for a valid terminal status, which stops polling', async () => {
    const spy = vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValue(done())
    const { result } = setup()
    expect(result.current.state).toBe('loading')
    await waitFor(() => expect(result.current.state).toBe('complete'))
    await new Promise((r) => setTimeout(r, 50))
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('polls again after the interval while the execution is not complete', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const spy = vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValue(st())
    const { result } = setup()
    await waitFor(() => expect(result.current.state).toBe('live'))
    expect(spy).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS + 50)
    })
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('keeps the last valid state through a transient error and marks it stale, never complete or failed', async () => {
    const spy = vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValueOnce(st())
    const { result } = setup()
    await waitFor(() => expect(result.current.state).toBe('live'))
    spy.mockRejectedValue(new RedTeamServiceError('unavailable', 'Source temporarily unavailable.'))
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.state).toBe('stale'))
    expect(result.current.status?.lifecycle).toBe('running')
    expect(result.current.error?.message).toMatch(/temporarily unavailable/)
    expect(result.current.lastGoodAt).toBeDefined()
  })

  it('pauses (suspends) on a fault retrying cannot fix, keeping the last valid state and offering Retry', async () => {
    const spy = vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValueOnce(st())
    const { result } = setup()
    await waitFor(() => expect(result.current.state).toBe('live'))
    for (const err of [new RedTeamServiceError('not-found', 'Gone.'), new NotConnectedError('Backend not connected.'), new RedTeamServiceError('invalid-data', 'Bad data.')]) {
      spy.mockRejectedValueOnce(err)
      act(() => result.current.retry())
      await waitFor(() => expect(result.current.state).toBe('suspended'))
      expect(result.current.status?.lifecycle).toBe('running')
      spy.mockResolvedValueOnce(st())
      act(() => result.current.retry())
      await waitFor(() => expect(result.current.state).toBe('live'))
    }
  })

  it('suspends, keeping the last consistent state, when the source contradicts itself', async () => {
    const spy = vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValueOnce(done())
    const { result } = setup()
    await waitFor(() => expect(result.current.state).toBe('complete'))
    spy.mockResolvedValue(st())
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.state).toBe('complete')
    expect(result.current.status?.lifecycle).toBe('completed')
    expect((result.current.error as RedTeamServiceError).issues.join(' ')).toMatch(/was completed and is now reported as running/)
  })

  it('rejects a status that is not an experiment execution', async () => {
    const plain = { ...st(), experiment: undefined } as unknown as ExperimentExecutionStatus
    vi.spyOn(services.redTeam, 'getExecutionStatus').mockResolvedValue(plain)
    const { result } = setup()
    await waitFor(() => expect(result.current.state).toBe('suspended'))
    expect(result.current.status).toBeUndefined()
  })
})
