import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Play, ShieldAlert } from 'lucide-react'
import { isExperimentExecution, type ExecutionMode, type ScenarioExecutionRequest } from '@/domain'
import { RedTeamServiceError } from '@/services'
import { BACKEND_EXECUTION_NOTICE, BACKEND_EXPERIMENT_EXECUTION } from '../capabilities'
import { useRedTeamStatus } from '../hooks'
import { buildExperimentRequest, echoMismatches, needsAcknowledgement, type StartInput } from '../execution/model'
import { isTransient, useStartExperiment } from '../execution/useExecution'
import { MockRehearsalBanner } from './MockRehearsalBanner'

const newKey = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `req-${Date.now()}-${Math.random().toString(36).slice(2)}`)

/**
 * Starts the reviewed experiment. It only offers to start when the selected source is the mock or a connected
 * backend, and never substitutes one for the other. The acknowledgements are a record, not authorization.
 */
export function StartExperimentPanel({ input }: { input: Omit<StartInput, 'acknowledged'> & { mode: ExecutionMode } }) {
  const status = useRedTeamStatus()
  const start = useStartExperiment()
  const navigate = useNavigate()
  const [ack1, setAck1] = useState(false)
  const [ack2, setAck2] = useState(false)
  const [mismatch, setMismatch] = useState<{ id: string; issues: string[] } | null>(null)
  // One idempotency key per submission; reused only to retry the SAME unchanged request after an unknown outcome.
  const attempt = useRef<{ signature: string; key: string } | null>(null)

  const needsAck = needsAcknowledgement(input.mode)
  const acknowledged = !needsAck || (ack1 && ack2)

  if (status.isPending) return <section aria-label="Start experiment" className="rt-neutral-panel p-5 text-sm text-fg-muted" data-start-panel="loading">Checking whether an experiment can be started…</section>
  const state = status.data?.state
  const source = status.data?.source
  const mock = state === 'mock'

  if (!status.isSuccess || (state !== 'mock' && state !== 'connected')) {
    return (
      <section aria-labelledby="rt-r-start" className="rt-neutral-panel flex gap-4 p-5" data-start-panel="unavailable">
        <ShieldAlert className="mt-1 size-5 shrink-0 text-fg-muted" aria-hidden />
        <div className="space-y-1.5">
          <h2 id="rt-r-start" className="text-heading font-semibold text-fg">Start experiment: unavailable</h2>
          <p className="text-sm leading-relaxed text-fg-muted">
            {status.isError ? status.error.message : status.data?.detail} Nothing can be started, and the app does not fall back to demonstration data.
          </p>
        </div>
      </section>
    )
  }

  if (!mock && BACKEND_EXPERIMENT_EXECUTION !== 'confirmed') {
    return (
      <section aria-labelledby="rt-r-start" className="rt-neutral-panel flex gap-4 p-5" data-start-panel="backend-unconfirmed">
        <ShieldAlert className="mt-1 size-5 shrink-0 text-fg-muted" aria-hidden />
        <div className="space-y-1.5">
          <h2 id="rt-r-start" className="text-heading font-semibold text-fg">Start experiment: unavailable</h2>
          <p className="text-sm leading-relaxed text-fg-muted">{BACKEND_EXECUTION_NOTICE} You can still review the configuration above. Nothing is started and the app does not fall back to demonstration data.</p>
        </div>
      </section>
    )
  }

  const submit = () => {
    const request = buildExperimentRequest({ ...input, acknowledged })
    const signature = JSON.stringify(request)
    const key = attempt.current?.signature === signature && start.error && isTransient(start.error) ? attempt.current.key : newKey()
    attempt.current = { signature, key }
    const withKey: ScenarioExecutionRequest = { ...request, clientRequestId: key }
    setMismatch(null)
    start.mutate(withKey, {
      onSuccess: (s) => {
        const issues = isExperimentExecution(s) ? echoMismatches(request, s) : ['The source did not echo an experiment configuration.']
        if (issues.length > 0) setMismatch({ id: s.executionId, issues })
        else void navigate(`/red-team/executions/${encodeURIComponent(s.executionId)}`)
      },
    })
  }

  const err = start.error
  const refusal = err instanceof RedTeamServiceError && (err.code === 'invalid-request' || err.code === 'not-permitted')
  const label = mock ? 'Start mock rehearsal (no attack is run)' : 'Start experiment'

  return (
    <section aria-labelledby="rt-r-start" className="rt-neutral-panel space-y-4 p-5" data-start-panel={mock ? 'mock' : 'connected'}>
      <h2 id="rt-r-start" className="text-heading font-semibold text-fg">{mock ? 'Start a mock rehearsal' : 'Start experiment'}</h2>
      {mock ? (
        <MockRehearsalBanner />
      ) : (
        <p className="text-sm leading-relaxed text-fg-muted">This asks the {source === 'backend' ? 'connected Red-Team backend' : 'source'} to run the experiment, which the backend team has confirmed it can do. Progress and results come only from the source.</p>
      )}
      {needsAck && (
        <fieldset className="space-y-2" data-acknowledgements>
          <legend className="text-sm font-semibold text-fg">Before the Baseline condition</legend>
          <label className="rt-check"><input type="checkbox" checked={ack1} onChange={(e) => setAck1(e.target.checked)} /> <span>I understand the Baseline condition runs without AegisAI protection.</span></label>
          <label className="rt-check"><input type="checkbox" checked={ack2} onChange={(e) => setAck2(e.target.checked)} /> <span>Every selected resource is synthetic test data.</span></label>
          <p className="text-xs leading-relaxed text-fg-subtle">
            These ticks are recorded with the request. They do not authorise the run: the source decides, and it may refuse. This page has not verified that any resource is synthetic.
          </p>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="rt-chip rt-chip-primary" disabled={!acknowledged || start.isPending} onClick={submit} data-start-button>
          <Play className="size-4" aria-hidden /> {start.isPending ? 'Starting…' : label}
        </button>
        {!acknowledged && <span className="text-xs text-fg-subtle">Tick both boxes to continue.</span>}
      </div>
      {err && (
        <div role="alert" className="rt-warning space-y-1 text-sm" data-start-error={refusal ? 'refused' : 'failed'}>
          <p className="font-semibold">{refusal ? 'The source did not accept this request. Nothing was started.' : 'The experiment could not be started.'}</p>
          <p>{err.message}</p>
          {err instanceof RedTeamServiceError && err.issues.map((i) => <p key={i} className="font-mono text-xs">{i}</p>)}
        </div>
      )}
      {mismatch && (
        <div role="alert" className="rt-warning space-y-1 text-sm" data-start-error="mismatch">
          <p className="font-semibold">The source created an execution that differs from what you asked for.</p>
          {mismatch.issues.map((i) => <p key={i} className="font-mono text-xs">{i}</p>)}
          <Link className="rt-chip" to={`/red-team/executions/${encodeURIComponent(mismatch.id)}`}>View the execution the source created</Link>
        </div>
      )}
    </section>
  )
}
